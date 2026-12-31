import { buildTable, catCol, features, numCol, parseDelimited, rowsById, takeRows, target, type Column, type Table } from '../core/table'
import { DATASETS } from '../datasets'
import { evaluate, classScores, regScores, type EvalResult } from '../ml/evaluate'
import { predict, train, type Learner, type Model } from '../ml/models'
import type { Condition, Payload, RunResult, Settings } from './types'

export type Files = Map<string, { name: string; text: string }>
export type Inputs = Record<string, Payload[]>

const shape = (t: Table) => `${t.n.toLocaleString()}행 · ${t.cols.length}열`

export function run(type: string, title: string, s: Settings, inp: Inputs, files: Files): RunResult {
  const table = () => inp.data[0] as Table
  switch (type) {
    case 'file': {
      const f = files.get(s.fileId)
      if (!f) throw new Error(s.fileName ? `"${s.fileName}" 파일을 이 기기에서 찾을 수 없습니다. 다시 열어 주세요.` : '파일을 열어 주세요.')
      const raw = parseDelimited(f.text)
      const all = buildTable(f.name, raw, Object.fromEntries(Object.entries(s.over as Settings).map(([k, o]) => [k, o.role === 'skip' ? { ...o, role: undefined } : o])))
      const t = buildTable(f.name, raw, s.over)
      return { outputs: { data: t }, view: { all }, summary: shape(t) }
    }
    case 'dataset': {
      const d = DATASETS.find(d => d.id === s.id) ?? DATASETS[0]
      const t = buildTable(d.name, parseDelimited(d.csv), { [d.target]: { role: 'target' } })
      return { outputs: { data: t }, view: { table: t }, summary: `${d.name} · ${t.n}행` }
    }
    case 'table':
    case 'scatter': {
      const t = table()
      const sel = rowsById(t, s.sel)
      return {
        outputs: { data: t, selected: sel.length ? takeRows(t, sel) : undefined },
        view: { table: t },
        summary: sel.length ? `${sel.length.toLocaleString()}행 선택` : shape(t),
      }
    }
    case 'dist':
    case 'box':
    case 'save': return { outputs: {}, view: { table: table() }, summary: shape(table()) }
    case 'columns': {
      const t = table()
      const cols: Column[] = []
      const changed = Object.entries(s.roles as Record<string, string>)
      const newTarget = changed.find(([n, r]) => r === 'target' && t.cols.some(c => c.name === n))?.[0]
      for (const c of t.cols) {
        let role = s.roles[c.name] ?? c.role
        if (role === 'target' && newTarget && c.name !== newTarget) role = 'feature'
        if (role !== 'skip') cols.push({ ...c, role: c.kind === 'text' ? 'meta' : role })
      }
      const out = { ...t, cols }
      const y = target(out)
      return { outputs: { data: out }, view: { table: t, out }, summary: `특성 ${features(out).length}개${y ? ` · 목표 ${y.name}` : ''}` }
    }
    case 'rows': {
      const t = table()
      const keep = matcher(t, s.conds)
      const a: number[] = [], b: number[] = []
      for (let i = 0; i < t.n; i++) (keep(i) ? a : b).push(i)
      return { outputs: { match: takeRows(t, a), rest: takeRows(t, b) }, view: { table: t, match: a.length }, summary: `${t.n.toLocaleString()}행 중 ${a.length.toLocaleString()}행` }
    }
    case 'tree':
    case 'knn':
    case 'logistic':
    case 'linear': {
      const learner = { algo: type, name: title, ...s } as Learner
      const t = inp.data?.[0] as Table | undefined
      if (!t) return { outputs: { learner }, view: {}, summary: '학습기 준비됨' }
      const m = train(learner, t)
      const summary = m.algo === 'tree' ? `잎 ${m.leaves}개 · 깊이 ${m.depth}` : `${m.trainedOn.toLocaleString()}행으로 학습`
      return { outputs: { learner, model: m }, view: { model: m.algo === 'knn' ? { ...m, X: undefined, y: undefined } : m }, summary }
    }
    case 'treeview': {
      const m = inp.model[0] as Model
      if (m.algo !== 'tree') throw new Error('결정 트리 모델만 그릴 수 있습니다. [결정 트리]의 "학습된 모델"을 이어 주세요.')
      return { outputs: {}, view: { model: m }, summary: `잎 ${m.leaves}개 · 깊이 ${m.depth}` }
    }
    case 'test': {
      const r = evaluate(unique(inp.learner as Learner[]), table(), inp.test?.[0] as Table | undefined, s as any)
      const key = r.target.kind === 'cat' ? 'ca' : 'r2'
      const ok = r.runs.filter(x => !x.error)
      if (!ok.length) throw new Error(r.runs[0].error)
      const best = ok.reduce((a, b) => (b.scores[key] > a.scores[key] ? b : a))
      const score = key === 'ca' ? `정확도 ${(best.scores.ca * 100).toFixed(1)}%` : `R² ${best.scores.r2.toFixed(3)}`
      return {
        outputs: { eval: { ...r, runs: ok } },
        view: { target: r.target, n: r.actual.length, runs: r.runs.map(({ name, scores, error }) => ({ name, scores, error })) },
        summary: ok.length > 1 ? `최고 ${score}` : score,
      }
    }
    case 'predict': {
      const t = table()
      const models = unique(inp.model as Model[])
      const taken = new Set(t.cols.map(c => c.name))
      const add: Column[] = []
      const scores: { name: string; kind: string; scores: Record<string, number> | null }[] = []
      const name = (n: string) => { let k = n; for (let i = 2; taken.has(k); i++) k = `${n} (${i})`; taken.add(k); return k }
      for (const m of models) {
        const p = predict(m, t)
        add.push(m.target.kind === 'cat' ? catCol(name(m.name), p.value, m.target.cats, 'meta') : numCol(name(m.name), p.value, 'meta'))
        p.proba.forEach((v, k) => add.push(numCol(name(`${m.name}: ${m.target.cats[k]}`), v, 'meta')))
        scores.push({ name: m.name, kind: m.target.kind, scores: scoreAgainst(m, t, p) })
      }
      const out = { ...t, cols: [...t.cols, ...add] }
      return { outputs: { data: out }, view: { table: out, added: add.map(c => c.name), scores }, summary: `${t.n.toLocaleString()}행 예측` }
    }
    case 'confusion': {
      const e = inp.eval[0] as EvalResult
      if (e.target.kind !== 'cat') throw new Error('혼동 행렬은 범주를 맞히는 분류 모델에만 쓸 수 있습니다.')
      const r = e.runs[Math.min(s.run, e.runs.length - 1)]
      const K = e.target.cats.length
      const m = Array.from({ length: K }, () => new Array<number>(K).fill(0))
      const picked = new Set(s.cells as string[])
      const rows: number[] = []
      for (let i = 0; i < e.actual.length; i++) {
        m[e.actual[i]][r.predicted[i]]++
        if (picked.has(`${e.actual[i]}-${r.predicted[i]}`)) rows.push(i)
      }
      const wrong = e.actual.length - m.reduce((a, row, k) => a + row[k], 0)
      const out = rows.length ? takeRows(e.data, rows) : undefined
      if (out) out.cols = [...out.cols, catCol(`예측(${r.name})`, rows.map(i => r.predicted[i]), e.target.cats, 'meta')]
      return { outputs: { selected: out }, view: { matrix: m, cats: e.target.cats, names: e.runs.map(r => r.name), target: e.target.name, picked: rows.length }, summary: rows.length ? `${rows.length}행 선택` : `틀린 예측 ${wrong}개` }
    }
  }
  throw new Error(`알 수 없는 위젯입니다: ${type}`)
}

/** 이름이 같은 모델이 여럿이면 번호를 붙여 구분한다. */
function unique<T extends { name: string }>(list: T[]): T[] {
  const seen = new Map<string, number>()
  return list.map(x => {
    const k = (seen.get(x.name) ?? 0) + 1
    seen.set(x.name, k)
    return k > 1 ? { ...x, name: `${x.name} (${k})` } : x
  })
}

function scoreAgainst(m: Model, t: Table, p: { value: Float64Array; proba: Float64Array[] }) {
  const y = t.cols.find(c => c.name === m.target.name && c.kind === m.target.kind)
  if (!y) return null
  const actual = m.target.kind === 'cat' ? y.num.map(v => (Number.isNaN(v) ? NaN : m.target.cats.indexOf(y.cats[v]))) : y.num
  const rows: number[] = []
  actual.forEach((v, i) => { if (v >= 0 || (m.target.kind === 'num' && !Number.isNaN(v))) rows.push(i) })
  if (!rows.length) return null
  const pick = (v: Float64Array) => Float64Array.from(rows, i => v[i])
  return m.target.kind === 'cat' ? classScores(pick(actual), pick(p.value), p.proba.map(pick)) : regScores(pick(actual), pick(p.value))
}

function matcher(t: Table, conds: Condition[]) {
  const tests = conds.flatMap(({ col, op, value }) => {
    const c = t.cols.find(c => c.name === col)
    if (!c) return []
    const empty = (i: number) => (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i]))
    if (op === 'known') return [(i: number) => !empty(i)]
    if (op === 'missing') return [empty]
    if (value === '') return []
    if (c.kind === 'num') {
      const v = Number(value)
      if (Number.isNaN(v)) return []
      const f = { '=': (x: number) => x === v, '≠': (x: number) => x !== v, '>': (x: number) => x > v, '≥': (x: number) => x >= v, '<': (x: number) => x < v, '≤': (x: number) => x <= v }[op]
      return f ? [(i: number) => !empty(i) && f(c.num[i])] : []
    }
    const get = (i: number) => (c.kind === 'cat' ? c.cats[c.num[i]] : c.text[i])
    if (op === '포함') return [(i: number) => !empty(i) && get(i).includes(value)]
    return [(i: number) => !empty(i) && (get(i) === value) === (op !== '≠')]
  })
  return (i: number) => tests.every(f => f(i))
}
