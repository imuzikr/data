import { buildTable, catCol, features, numCol, parseDelimited, rowsById, takeRows, target, type Column, type Table } from '../core/table'
import { correlations, dropUnused, focusPair, impute, merge, plainTable, sample, stack, textCol } from '../core/ops'
import { uniqueName } from '../core/names'
import { DATASETS } from '../datasets'
import { evaluate, classScores, regScores, type EvalResult } from '../ml/evaluate'
import { kmeans } from '../ml/kmeans'
import { pca } from '../ml/pca'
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
      const keep = matcher(t, s.conds, s.any)
      const a: number[] = [], b: number[] = []
      for (let i = 0; i < t.n; i++) (keep(i) ? a : b).push(i)
      const tidy = s.purge ? dropUnused : (x: Table) => x
      return { outputs: { match: tidy(takeRows(t, a)), rest: tidy(takeRows(t, b)) }, view: { table: t, match: a.length }, summary: `${t.n.toLocaleString()}행 중 ${a.length.toLocaleString()}행` }
    }
    case 'sampler': {
      const t = table()
      const r = sample(t, s as any)
      return { outputs: { sample: r.pick, rest: r.rest }, view: { n: t.n, pick: r.pick.n, rest: r.rest.n, target: target(t)?.kind === 'cat' ? target(t)!.name : '' }, summary: `${r.pick.n.toLocaleString()}행 뽑음 · 나머지 ${r.rest.n.toLocaleString()}행` }
    }
    case 'merge': {
      const a = table(), b = inp.extra[0] as Table
      const names = [a, b].map(t => t.cols.map(c => c.name))
      if (s.way === 'stack') {
        try {
          const { table: out, ...r } = stack([a, ...(inp.extra as Table[])], s.columns, s.source)
          return { outputs: { data: out }, view: { names, pairs: s.on, table: out, ...r }, summary: shape(out) }
        } catch (e) { return { outputs: {}, view: { names, pairs: s.on, problem: (e as Error).message }, summary: '이어 붙일 수 없어요' } }
      }
      try {
        const { table: out, ...r } = merge(a, b, s.mode, s.on)
        return { outputs: { data: out }, view: { names, table: out, left: a.n, right: b.n, extras: inp.extra.length, ...r }, summary: shape(out) }
      } catch (e) {
        // 기준 열을 다시 고를 수 있도록 창은 열어 둔다.
        return { outputs: {}, view: { names, pairs: s.on, problem: (e as Error).message }, summary: '기준 열을 확인해 주세요' }
      }
    }
    case 'impute': {
      const t = table()
      const r = impute(t, s as any)
      const empty = r.info.reduce((n, c) => n + c.missing, 0)
      const left = impute(r.table, { all: 'keep', by: {}, value: {} }).info.reduce((n, c) => n + c.missing, 0)
      return { outputs: { data: r.table }, view: { cols: t.cols.map(({ name, kind, role }) => ({ name, kind, role })), info: r.info, n: t.n, out: r.table.n, left }, summary: !empty ? '비어 있는 값 없음' : r.dropped ? `${r.table.n.toLocaleString()}행 남음` : `빈칸 ${empty.toLocaleString()}개 중 ${(empty - left).toLocaleString()}개 채움` }
    }
    case 'corr': {
      const t = table()
      const c = correlations(t, s.method)
      if (c.names.length < 2) throw new Error('상관관계를 보려면 숫자로 된 열이 두 개 이상 필요합니다.')
      const list = c.names.flatMap((a, i) => c.names.slice(0, i).map((b, j) => ({ a: b, b: a, r: c.r[i][j] }))).filter(p => !Number.isNaN(p.r)).sort((x, y) => Math.abs(y.r) - Math.abs(x.r))
      if (!list.length) throw new Error('값이 모두 같은 열뿐이라 상관관계를 구할 수 없습니다.')
      const pair: string[] = s.pair.length === 2 && s.pair.every((p: string) => c.names.includes(p)) ? s.pair : [list[0].a, list[0].b]
      const out = plainTable('상관계수', [textCol('변수 1', list.map(p => p.a)), textCol('변수 2', list.map(p => p.b)), numCol('상관계수', list.map(p => p.r))])
      return { outputs: { data: focusPair(t, pair), table: out }, view: { ...c, list: list.slice(0, 60), pair }, summary: `가장 강한 관계 ${list[0].r.toFixed(2)}` }
    }
    case 'kmeans': {
      const t = table()
      const r = kmeans(t, s as any)
      const taken = new Set(t.cols.map(c => c.name))
      let name = '묶음'
      for (let i = 2; taken.has(name); i++) name = `묶음 (${i})`
      const cats = r.sizes.map((_, i) => `묶음 ${i + 1}`)
      const centers = plainTable('묶음의 중심', [catCol('묶음', cats.map((_, i) => i), cats, 'meta'), ...r.names.map((n, j) => numCol(n === '묶음' ? '묶음 (2)' : n, r.centers.map(c => c[j])))])
      return { outputs: { data: { ...t, cols: [...t.cols, catCol(name, r.label, cats, 'meta')] }, centers }, view: { ...r, label: undefined }, summary: `${r.k}개로 묶음 · 실루엣 ${r.scores.find(x => x.k === r.k)!.silhouette.toFixed(2)}` }
    }
    case 'pca': {
      const t = table()
      const r = pca(t, s.scale)
      const k = Math.min(s.k, r.names.length)
      const taken = new Set(t.cols.map(c => c.name))
      const names = r.ratio.map((_, i) => uniqueName(`주성분 ${i + 1}`, taken))
      const axes = (role: 'feature' | 'meta') => r.scores.slice(0, k).map((v, i) => numCol(names[i], v, role))
      const weights = plainTable('주성분 무게', [textCol('특성', r.names), ...names.slice(0, k).map((n, i) => numCol(n, r.loadings[i]))])
      const kept = r.ratio.slice(0, k).reduce((a, b) => a + b, 0)
      return {
        outputs: { data: { ...t, cols: [...axes('feature'), ...t.cols.filter(c => c.role !== 'feature')] }, all: { ...t, cols: [...t.cols, ...axes('meta')] }, table: weights },
        view: { k, names: r.names, ratio: r.ratio, loadings: r.loadings, skipped: r.skipped }, summary: `${r.names.length}개를 ${k}개로 · 정보 ${(kept * 100).toFixed(0)}% 유지`,
      }
    }
    case 'tree':
    case 'forest':
    case 'knn':
    case 'bayes':
    case 'logistic':
    case 'linear':
    case 'svm':
    case 'neural': {
      const learner = { algo: type, name: title, ...s } as Learner
      const t = inp.data?.[0] as Table | undefined
      if (!t) return { outputs: { learner }, view: {}, summary: '학습기 준비됨' }
      const m = train(learner, t)
      const summary = m.algo === 'tree' ? `잎 ${m.leaves}개 · 깊이 ${m.depth}` : m.algo === 'forest' ? `나무 ${m.roots.length}그루로 학습` : m.algo === 'svm' ? `서포트 벡터 ${m.supports.reduce((a, b) => a + b, 0).toLocaleString()}개` : `${m.trainedOn.toLocaleString()}행으로 학습`
      return { outputs: { learner, model: m }, view: { model: slim(m) }, summary }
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
        view: { target: r.target, n: r.actual.length, runs: r.runs.map(({ name, scores, by, error }) => ({ name, scores, by, error })) },
        summary: ok.length > 1 ? `최고 ${score}` : score,
      }
    }
    case 'predict': {
      const t = table()
      const models = unique(inp.model as Model[])
      const taken = new Set(t.cols.map(c => c.name))
      const add: Column[] = []
      const preds: { name: string; cats: string[]; cols: string[]; error: Float64Array | null }[] = []
      const scores: { name: string; kind: string; scores: Record<string, number> | null }[] = []
      const name = (n: string) => { let k = n; for (let i = 2; taken.has(k); i++) k = `${n} (${i})`; taken.add(k); return k }
      for (const m of models) {
        const p = predict(m, t)
        add.push(m.target.kind === 'cat' ? catCol(name(m.name), p.value, m.target.cats, 'meta') : numCol(name(m.name), p.value, 'meta'))
        p.proba.forEach((v, k) => add.push(numCol(name(`${m.name}: ${m.target.cats[k]}`), v, 'meta')))
        const cols = add.slice(-1 - p.proba.length).map(c => c.name)
        // 범주는 정답에 주지 않은 확률(1 − 정답의 확률), 숫자는 예측에서 실제 값을 뺀 값
        const actual = actualOf(m, t)
        preds.push({ name: cols[0], cats: m.target.kind === 'cat' ? m.target.cats : [], cols, error: actual && Float64Array.from(actual, (v, i) => (m.target.kind === 'num' ? p.value[i] - v : v >= 0 ? 1 - p.proba[v][i] : NaN)) })
        scores.push({ name: m.name, kind: m.target.kind, scores: scoreAgainst(m, t, p) })
      }
      const out = { ...t, cols: [...t.cols, ...add] }
      return { outputs: { data: out }, view: { table: out, added: add.map(c => c.name), preds, scores }, summary: `${t.n.toLocaleString()}행 예측` }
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

/** 화면에서 쓰지 않는 큰 덩어리는 보내지 않는다. */
function slim(m: Model) {
  if (m.algo === 'knn') return { ...m, X: undefined, y: undefined }
  if (m.algo === 'forest') return { ...m, roots: undefined, trees: m.roots.length }
  if (m.algo === 'svm') return { ...m, sv: undefined, machines: undefined }
  return m
}

/** 모델이 아는 범주 번호로 바꾼 정답. 모르는 범주는 -1, 정답 열이 없으면 null. */
function actualOf(m: Model, t: Table): Float64Array | null {
  const y = t.cols.find(c => c.name === m.target.name && c.kind === m.target.kind)
  return y ? (m.target.kind === 'cat' ? y.num.map(v => (Number.isNaN(v) ? NaN : m.target.cats.indexOf(y.cats[v]))) : y.num) : null
}
function scoreAgainst(m: Model, t: Table, p: { value: Float64Array; proba: Float64Array[] }) {
  const actual = actualOf(m, t)
  if (!actual) return null
  const rows: number[] = []
  actual.forEach((v, i) => { if (v >= 0 || (m.target.kind === 'num' && !Number.isNaN(v))) rows.push(i) })
  if (!rows.length) return null
  const pick = (v: Float64Array) => Float64Array.from(rows, i => v[i])
  return m.target.kind === 'cat' ? classScores(pick(actual), pick(p.value), p.proba.map(pick)) : regScores(pick(actual), pick(p.value))
}

function matcher(t: Table, conds: Condition[], any = false) {
  const tests = conds.flatMap(({ col, op, value, value2 }) => {
    const c = t.cols.find(c => c.name === col)
    if (!c) return []
    const empty = (i: number) => (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i]))
    if (op === 'known') return [(i: number) => !empty(i)]
    if (op === 'missing') return [empty]
    if (value === '') return []
    if (c.kind === 'num') {
      const v = Number(value)
      if (Number.isNaN(v)) return []
      if (op === '사이') {
        if (!value2 || Number.isNaN(Number(value2))) return []
        const [a, b] = [Math.min(v, Number(value2)), Math.max(v, Number(value2))]
        return [(i: number) => c.num[i] >= a && c.num[i] <= b]
      }
      const f = { '=': (x: number) => x === v, '≠': (x: number) => x !== v, '>': (x: number) => x > v, '≥': (x: number) => x >= v, '<': (x: number) => x < v, '≤': (x: number) => x <= v }[op]
      return f ? [(i: number) => !empty(i) && f(c.num[i])] : []
    }
    const get = (i: number) => (c.kind === 'cat' ? c.cats[c.num[i]] : c.text[i])
    if (op === '포함') return [(i: number) => !empty(i) && get(i).includes(value)]
    return [(i: number) => !empty(i) && (get(i) === value) === (op !== '≠')]
  })
  return (i: number) => (any && tests.length ? tests.some(f => f(i)) : tests.every(f => f(i)))
}
