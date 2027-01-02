import { buildTable, catCol, features, numCol, parseDelimited, rowsById, takeRows, target, type Column, type Table } from '../core/table'
import { correlations, dropUnused, focusPair, impute, merge, plainTable, sample, stack, textCol } from '../core/ops'
import { compute, Unknown } from '../core/formula'
import { readSliders, valuesOf } from '../core/sliders'
import { columnStats, groupBy, type Stat, type ColumnStat } from '../core/summary'
import { continuize, discretize } from '../core/recode'
import { readSheet, sheetTable } from '../core/sheet'
import { dotTable, readDots } from '../core/paint'
import { uniqueName } from '../core/names'
import { shuffled } from '../core/stats'
import { DATASETS } from '../datasets'
import { evaluate, classScores, regScores, type EvalResult } from '../ml/evaluate'
import { ColumnError, answersOf, doubtful, partly, strangers, unseenRows, type Columns, type Cover } from '../ml/cover'
import { importance, rocCurve } from '../ml/inspect'
import { kmeans, silhouetteRows } from '../ml/kmeans'
import { encode, fitEncoder } from '../ml/encode'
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
    case 'input': {
      const sheet = readSheet(s), t = sheetTable(title, sheet)
      if (!t) return { status: 'waiting', outputs: {}, view: {}, summary: '값을 적어 주세요' }
      return { outputs: { data: t }, view: { table: t, kinds: Object.fromEntries(t.cols.map(c => [c.name, c.kind])) }, summary: shape(t) }
    }
    case 'paint': {
      const t = dotTable(title, readDots(s.dots), !!s.group)
      return t ? { outputs: { data: t }, view: { table: t }, summary: `점 ${t.n.toLocaleString()}개` } : { status: 'waiting', outputs: {}, view: {}, summary: '점을 찍어 주세요' }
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
    case 'bar':
    case 'line':
    case 'violin':
    case 'heatmap':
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
      return { outputs: { sample: r.pick, rest: r.rest }, view: { table: r.pick, n: t.n, pick: r.pick.n, rest: r.rest.n, target: target(t)?.kind === 'cat' ? target(t)!.name : '' }, summary: `${r.pick.n.toLocaleString()}행 뽑음 · 나머지 ${r.rest.n.toLocaleString()}행` }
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
    case 'stats': {
      const t = table()
      const y = target(t)
      const color = y?.kind === 'cat' && y.cats.length <= 10 ? y : undefined
      const list = columnStats(t, color)
      const num = (name: string, f: (c: ColumnStat) => number) => numCol(name, list.map(f), 'feature')
      const out = plainTable('열 통계', [textCol('열', list.map(c => c.name)), textCol('종류', list.map(c => ({ num: '숫자', cat: '범주', text: '글자' })[c.kind])), num('평균', c => c.mean), num('중앙값', c => c.median), num('표준편차', c => c.sd), num('최솟값', c => c.min), num('최댓값', c => c.max), textCol('가장 흔한 값', list.map(c => c.mode)), num('서로 다른 값', c => c.distinct), num('빈칸', c => c.missing)])
      const empty = list.reduce((a, c) => a + c.missing, 0)
      return { outputs: { table: out }, view: { list, n: t.n, color: color && { name: color.name, cats: color.cats } }, summary: `${shape(t)}${empty ? ` · 빈칸 ${empty.toLocaleString()}개` : ''}` }
    }
    case 'continuize': {
      const r = continuize(table(), s as any)
      return { outputs: { data: r.table }, view: { made: r.made }, summary: shape(r.table) }
    }
    case 'discretize': {
      const r = discretize(table(), s as any)
      return { outputs: { data: r.table }, view: { info: r.info }, summary: `${r.info.filter(c => c.names.length).length}개 열을 구간으로` }
    }
    case 'groupby': {
      const t = table()
      const has = (n: string) => t.cols.find(c => c.name === n)
      const auto = t.cols.find(c => c.kind === 'cat' && c.role === 'target') ?? t.cols.find(c => c.kind === 'cat')
      const keys = (s.keys as string[]).flatMap(n => has(n) ?? [])
      if (!keys.length && auto) keys.push(auto)
      const numeric = t.cols.filter(c => c.kind === 'num')
      const values = (s.values as string[] | null)?.flatMap(n => numeric.find(c => c.name === n && !keys.includes(c)) ?? []) ?? numeric.filter(c => !keys.includes(c))
      const view = { cols: t.cols.map(({ name, kind }) => ({ name, kind })), keys: keys.map(c => c.name), values: values.map(c => c.name) }
      if (!keys.length) return { outputs: {}, view, summary: '묶을 기준을 골라 주세요' }
      const out = groupBy(t, keys, values, s.stats as Stat[])
      return { outputs: { data: out }, view: { ...view, table: out }, summary: `${out.n.toLocaleString()}개 집단 · ${out.cols.length}열` }
    }
    case 'formula': {
      let t = table()
      const first = t.cols.length, vars = valuesOf(readSliders(s.sliders))
      const list = (s.list as { name: string; expr: string }[]).map(f => {
        if (!f.expr.trim()) return { problem: '', empty: 0, sample: '' }
        try {
          const name = uniqueName(f.name.trim() || '새 열', new Set(t.cols.map(c => c.name)))
          const { col, empty } = compute(f.expr, name, t, vars)
          t = { ...t, cols: [...t.cols, col] }
          return { problem: '', empty, sample: name }
        } catch (e) { return { problem: (e as Error).message, unknown: e instanceof Unknown ? e.word : undefined, empty: 0, sample: '' } }
      })
      const made = t.cols.length - first
      const wrong = list.some(x => x.problem)
      // 새로 만든 열이 표의 앞에 보이게 한다.
      return { outputs: { data: t }, view: { list, cols: table().cols.map(({ name, kind }) => ({ name, kind })), table: { ...t, cols: [...t.cols.slice(first), ...t.cols.slice(0, first)] }, made }, summary: wrong ? '식을 확인해 주세요' : made ? `새 열 ${made}개` : '식을 써 주세요' }
    }
    case 'silhouette': {
      const t = table()
      const groups = t.cols.filter(c => c.kind === 'cat')
      const g = groups.find(c => c.name === s.col) ?? groups.findLast(c => c.name.startsWith('묶음')) ?? target(t) ?? groups[0]
      if (!g || g.kind !== 'cat') throw new Error('묶음이나 범주 열이 필요합니다. 앞에 [k-평균 군집화]를 이어 보세요.')
      const src = { ...t, cols: t.cols.filter(c => c !== g) }
      const e = fitEncoder(src, s.scale)
      let rows = Array.from({ length: t.n }, (_, i) => i).filter(i => !Number.isNaN(g.num[i]))
      const all = rows.length
      if (all > 2000) rows = shuffled(all, 5).slice(0, 2000).map(i => rows[i]).sort((a, b) => a - b)
      if (new Set(rows.map(i => g.num[i])).size < 2) throw new Error(`"${g.name}"에 묶음이 두 개 이상 있어야 합니다.`)
      const v = silhouetteRows(encode(e, src), e.names.length, rows, [{ k: g.cats.length, label: g.num }])[0]
      const col = new Float64Array(t.n).fill(NaN)
      rows.forEach((r, i) => { col[r] = v[i] })
      const mean = v.reduce((a, b) => a + b, 0) / v.length
      const parts = g.cats.map((name, k) => { const at = rows.map((_, i) => i).filter(i => g.num[rows[i]] === k).sort((a, b) => v[b] - v[a]); return { name, k, v: at.map(i => v[i]), ids: at.map(i => t.ids[rows[i]]) } }).filter(p => p.v.length)
      return { outputs: { data: { ...t, cols: [...t.cols, numCol(uniqueName('실루엣', new Set(t.cols.map(c => c.name))), col, 'meta')] } }, view: { parts, mean, rows: { ids: Int32Array.from(rows, i => t.ids[i]), n: rows.length, root: t.root }, col: g.name, options: groups.map(c => c.name), used: rows.length, all }, summary: `평균 실루엣 ${mean.toFixed(2)}` }
    }
    case 'roc': {
      const e = inp.eval[0] as EvalResult
      if (e.target.kind !== 'cat') throw new Error('ROC 곡선은 범주를 맞히는 분류 모델에만 쓸 수 있습니다.')
      const cats = e.target.cats
      const k = Math.max(0, cats.includes(s.cls) ? cats.indexOf(s.cls) : cats.length === 2 ? 1 : 0)
      const P = e.actual.reduce((a, v) => a + +(v === k), 0)
      if (!P || P === e.actual.length) throw new Error(`시험한 행이 모두 "${cats[k]}"이거나 하나도 아니어서 곡선을 그릴 수 없습니다.`)
      const runs = e.runs.map(r => ({ name: r.name, auc: r.by![k].auc, curve: rocCurve(e.actual, r.proba[k], k) }))
      const best = runs.reduce((a, b) => (b.auc > a.auc ? b : a))
      return { outputs: {}, view: { runs, cats, cls: cats[k], target: e.target.name, pos: P, neg: e.actual.length - P, cover: e.cover }, summary: `${runs.length > 1 ? '최고 ' : ''}AUC ${best.auc.toFixed(3)}${partly(e.cover)}` }
    }
    case 'importance': {
      const models = unique(inp.model as Model[])
      const at = Math.min(s.run, models.length - 1)
      const r = importance(models[at], table(), s.repeats, s.partial)
      if (r.held) return { status: 'held', outputs: {}, view: { ...r, at, names: models.map(m => m.name), kind: models[at].target.kind, total: table().n }, summary: waitWord(r.cover) }
      const out = plainTable('속성 중요도', [textCol('속성', r.list.map(x => x.name)), numCol('떨어진 점수', r.list.map(x => x.drop)), numCol('표준편차', r.list.map(x => x.sd))])
      return { outputs: { table: out }, view: { ...r, at, names: models.map(m => m.name), kind: models[at].target.kind, total: table().n }, summary: `가장 중요: ${r.list[0]?.name ?? '없음'}` }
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
      if (!t) return { status: 'ready', outputs: { learner }, view: {}, summary: '학습기 준비' }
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
      const view = { target: r.target, cover: r.cover, held: !!r.held, filled: [] as string[], runs: r.runs.map(({ name, scores, by, error, columns }) => ({ name, scores, by, error, columns })) }
      if (r.held) return { status: 'held', outputs: {}, view, summary: waitWord(r.cover) }
      const ok = r.runs.filter(x => !x.error)
      if (!ok.length) {
        if (r.runs.some(x => x.columns)) return { status: 'held', outputs: {}, view, summary: '학습에 쓴 열을 찾지 못했어요' }
        throw new Error(r.runs[0].error)
      }
      if (s.scheme === 'test') view.filled = (s.fill as string[] | undefined ?? []).filter(n => table().cols.some(c => c.name === n && c.role === 'feature') && !(inp.test![0] as Table).cols.some(c => c.name === n && c.kind === table().cols.find(x => x.name === n)!.kind))
      const best = ok.reduce((a, b) => (b.scores[key] > a.scores[key] ? b : a))
      const score = key === 'ca' ? `정확도 ${(best.scores.ca * 100).toFixed(1)}%` : `R² ${best.scores.r2.toFixed(3)}`
      return { outputs: { eval: { ...r, runs: ok } }, view, summary: (ok.length > 1 ? `최고 ${score}` : score) + partly(r.cover) }
    }
    case 'predict': {
      const t = table()
      const models = unique(inp.model as Model[])
      const taken = new Set(t.cols.map(c => c.name))
      const add: Column[] = []
      const preds: { name: string; cats: string[]; cols: string[]; error: Float64Array | null }[] = []
      const scores: { name: string; kind: string; scores: Record<string, number> | null; cover?: Cover }[] = []
      const stopped: { name: string; message: string; columns: Columns }[] = []
      const filled = new Set<string>(), strange = new Map<string, { col: string; values: string[]; rows: number }>()
      const name = (n: string) => { let k = n; for (let i = 2; taken.has(k); i++) k = `${n} (${i})`; taken.add(k); return k }
      for (const m of models) {
        let p: ReturnType<typeof predict>
        try { p = predict(m, t, s.fill) } catch (e) {
          if (!(e instanceof ColumnError)) throw e
          stopped.push({ name: m.name, message: e.message, columns: e.columns })
          continue
        }
        for (const q of m.encoder.parts) if (s.fill?.includes(q.name) && !t.cols.some(c => c.name === q.name && c.kind === q.kind)) filled.add(q.name)
        for (const x of strangers(m.encoder, t)) strange.set(x.col, x)
        add.push(m.target.kind === 'cat' ? catCol(name(m.name), p.value, m.target.cats, 'meta') : numCol(name(m.name), p.value, 'meta'))
        p.proba.forEach((v, k) => add.push(numCol(name(`${m.name}: ${m.target.cats[k]}`), v, 'meta')))
        const cols = add.slice(-1 - p.proba.length).map(c => c.name)
        // 범주는 정답에 주지 않은 확률(1 − 정답의 확률), 숫자는 예측에서 실제 값을 뺀 값
        const found = answersOf(m.target, t)
        preds.push({ name: cols[0], cats: m.target.kind === 'cat' ? m.target.cats : [], cols, error: found && Float64Array.from(found.actual, (v, i) => (m.target.kind === 'num' ? p.value[i] - v : v >= 0 ? 1 - p.proba[v][i] : NaN)) })
        // 예측은 모든 행에 하고, 채점은 정답을 아는 행으로만 한다. 처음 보는 정답이 있으면 사용자가 고를 때까지 미룬다.
        scores.push({ name: m.name, kind: m.target.kind, scores: found && found.cover.used && !doubtful(found.cover, s.partial) ? scoreAgainst(m, found.actual, p) : null, cover: found?.cover })
      }
      const view = { added: add.map(c => c.name), preds, scores, stopped, filled: [...filled], strange: [...strange.values()] }
      if (!preds.length) return { status: 'held', outputs: {}, view, summary: '학습에 쓴 열을 찾지 못했어요' }
      const out = { ...t, cols: [...t.cols, ...add] }
      return { outputs: { data: out }, view: { ...view, table: out }, summary: `${t.n.toLocaleString()}행 예측${stopped.length ? ` · 모델 ${stopped.length}개 멈춤` : ''}` }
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
      return { outputs: { selected: out }, view: { matrix: m, cats: e.target.cats, names: e.runs.map(r => r.name), target: e.target.name, picked: rows.length, cover: e.cover }, summary: rows.length ? `${rows.length}행 선택` : `틀린 예측 ${wrong}개${partly(e.cover)}` }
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

const waitWord = (c: Cover) => `점수 보류 · 처음 보는 정답 ${unseenRows(c).toLocaleString()}행`

function scoreAgainst(m: Model, actual: Float64Array, p: { value: Float64Array; proba: Float64Array[] }) {
  const rows: number[] = []
  actual.forEach((v, i) => { if (v >= 0 || (m.target.kind === 'num' && !Number.isNaN(v))) rows.push(i) })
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
