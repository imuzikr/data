/** 믿으면 안 되는 점수와 예측을 정상 결과처럼 보여 주지 않는지 본다. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildTable, parseDelimited, takeRows, type Table } from '../src/core/table'
import { Scheduler } from '../src/engine/scheduler'
import type { Graph, NodeState } from '../src/engine/types'
import { run } from '../src/engine/run'
import { SPEC } from '../src/engine/widgets'
import { EXAMPLES } from '../src/examples'
import { predict, train, type Learner } from '../src/ml/models'
import { evaluate } from '../src/ml/evaluate'

const review = JSON.parse(readFileSync(new URL('./review.dstudio', import.meta.url), 'utf8'))
const files = () => new Map<string, { name: string; text: string }>(review.files.map((f: { id: string; name: string; text: string }) => [f.id, { name: f.name, text: f.text }]))
const KNN: Learner = { algo: 'knn', name: 'K', k: 1, metric: 'euclidean', weights: 'distance', scale: true } as Learner
const table = (csv: string, over = {}): Table => buildTable('t', parseDelimited(csv), { class: { kind: 'cat', role: 'target' }, ...over })
const TRAIN = table('x,class\n1,A\n2,A\n9,B\n10,B')
const test = (t: Table, s = {}) => run('test', '', { scheme: 'test', ...s }, { data: [TRAIN], learner: [KNN], test: [t] }, new Map())
const guess = (t: Table, s = {}, train_ = TRAIN) => run('predict', '', s, { data: [t], model: [train(KNN, train_)] }, new Map())
const answers = (r: ReturnType<typeof guess>) => { const c = (r.outputs.data as Table).cols.find(c => c.name === 'K')!; return Array.from(c.num, v => c.cats[v]) }

describe('검토용 작업 파일', () => {
  const go = async (edit: (g: Graph) => void = () => {}, before?: (g: Graph) => void) => {
    const state: Record<string, NodeState> = {}
    const s = new Scheduler((id, st) => { state[id] = st })
    for (const [id, f] of files()) s.files.set(id, f)
    const g: Graph = structuredClone({ nodes: review.nodes.map((n: Graph['nodes'][0]) => ({ ...n, settings: { ...SPEC[n.type].defaults, ...n.settings } })), edges: review.edges })
    if (before) { before(g); await s.update(structuredClone(g), () => false, async () => {}) }
    edit(g)
    await s.update(g, () => false, async () => {})
    return state
  }
  it('①은 점수를 보류하고 까닭을 알린다', async () => {
    const s = await go()
    expect(s.score.status).toBe('held')
    expect(s.score.summary).not.toMatch(/정확도/)
    expect(s.score.view.cover).toEqual({ total: 3, used: 2, blank: 0, unseen: [{ name: 'C', n: 1 }] })
    expect(s.matrix.status).toBe('waiting')
    expect(s.matrix.view).toBeUndefined()
  })
  it('①에서 나머지만 평가하면 범위와 점수가 함께 보인다', async () => {
    const s = await go(g => { g.nodes.find(n => n.id === 'score')!.settings.partial = ['C'] })
    expect(s.score.summary).toBe('정확도 100.0% · 3행 중 2행')
    expect(s.matrix.summary).toBe('틀린 예측 0개 · 3행 중 2행')
  })
  it('점수가 나온 뒤 다시 보류되면 하위 위젯의 결과도 비운다', async () => {
    const s = await go(g => { g.nodes.find(n => n.id === 'score')!.settings.partial = [] }, g => { g.nodes.find(n => n.id === 'score')!.settings.partial = ['C'] })
    expect(s.matrix.status).toBe('waiting')
    expect(s.matrix.view).toBeUndefined()
  })
  it('②는 예측을 멈추고, 이름을 되돌리면 A와 B로 예측한다', async () => {
    const s = await go()
    expect(s.out.status).toBe('held')
    expect(s.out.view.stopped[0].columns).toMatchObject({ lost: [{ name: 'x', kind: 'num' }], found: 0 })
    expect(answers(guess(table('x,class\n1,A\n10,B')))).toEqual(['A', 'B'])
  })
})

describe('정답이 학습 데이터와 다를 때', () => {
  it('범주의 순서만 다르면 그대로 채점한다', () => {
    const r = test(table('x,class\n10,B\n1,A'))
    expect(r.summary).toBe('정확도 100.0%')
    expect(r.view.cover).toEqual({ total: 2, used: 2, blank: 0, unseen: [] })
  })
  it('정답이 모두 비어 있으면 점수를 내지 않는다', () => {
    expect(() => test(table('x,class\n1,\n10,'))).toThrow(/모두 비어/)
  })
  it('처음 보는 범주만 있으면 나머지만 평가를 골랐어도 점수를 내지 않는다', () => {
    expect(() => test(table('x,class\n1,C\n10,D'), { partial: ['C', 'D'] })).toThrow(/C, D/)
  })
  it('빈 정답은 보류하지 않고 빠진 행 수로 알린다', () => {
    const r = test(table('x,class\n1,A\n10,B\n3,'))
    expect(r.view.cover).toEqual({ total: 3, used: 2, blank: 1, unseen: [] })
    expect(r.summary).toBe('정확도 100.0% · 3행 중 2행')
  })
  it('고른 뒤에 또 다른 범주가 나타나면 다시 보류한다', () => {
    expect(test(table('x,class\n1,A\n7,C\n8,D'), { partial: ['C'] }).status).toBe('held')
  })
  it('목록에만 있고 학습한 행이 없는 범주도 처음 보는 정답이다', () => {
    const all = table('x,class\n1,A\n2,A\n9,B\n10,B\n20,C')
    const r = run('test', '', { scheme: 'test' }, { data: [takeRows(all, [0, 1, 2, 3])], learner: [KNN], test: [all] }, new Map())
    expect(r.status).toBe('held')
    expect(r.view.cover.unseen).toEqual([{ name: 'C', n: 1 }])
  })
  it('목표의 자료형이 다르면 까닭을 알린다', () => {
    expect(() => test(table('x,class\n1,5\n2,6', { class: { kind: 'num', role: 'target' } }))).toThrow(/숫자.*범주|범주.*숫자/)
  })
  it('예측은 하되 채점만 보류한다', () => {
    const t = table('x,class\n1,A\n10,B\n7,C')
    const r = guess(t)
    expect(answers(r)).toEqual(['A', 'B', 'B'])
    expect(r.view.scores[0].scores).toBeNull()
    expect(r.view.scores[0].cover.unseen).toEqual([{ name: 'C', n: 1 }])
    expect(guess(t, { partial: ['C'] }).view.scores[0].scores.ca).toBe(1)
  })
  it('속성 중요도도 같은 기준으로 보류한다', () => {
    const t = table('x,class\n1,A\n10,B\n7,C')
    const go = (s = {}) => run('importance', '', { run: 0, repeats: 2, ...s }, { data: [t], model: [train(KNN, TRAIN)] }, new Map())
    expect(go().status).toBe('held')
    expect(go({ partial: ['C'] }).view.cover).toMatchObject({ total: 3, used: 2 })
  })
})

describe('학습에 쓴 열이 예측 데이터와 다를 때', () => {
  const TWO = table('x,z,class\n1,5,A\n2,5,A\n9,1,B\n10,1,B')
  it('순서만 바뀌거나, 일부 칸이 비거나, 정답 열이 없어도 예측한다', () => {
    expect(answers(guess(table('class,z,x\nA,5,1\nB,1,10'), {}, TWO))).toEqual(['A', 'B'])
    expect(answers(guess(table('x,class\n1,A\n,B\n10,B')))).toHaveLength(3)
    const r = guess(table('x\n1\n10'))
    expect(answers(r)).toEqual(['A', 'B'])
    expect(r.view.scores[0].scores).toBeNull()
  })
  it('숫자 열이 글자나 범주로 바뀌면 멈춘다', () => {
    for (const kind of ['cat', 'text']) {
      const r = guess(table('x,class\n1,A\n10,B', { x: { kind } }))
      expect(r.status).toBe('held')
      expect(r.view.stopped[0].columns).toMatchObject({ lost: [{ name: 'x', kind: 'num', got: kind }], found: 0 })
    }
  })
  it('일부만 없으면 멈추고, 평균으로 채우기를 고르면 예측하면서 알린다', () => {
    const t = table('x,class\n1,A\n10,B')
    expect(guess(t, {}, TWO).status).toBe('held')
    const r = guess(t, { fill: ['z'] }, TWO)
    expect(answers(r)).toEqual(['A', 'B'])
    expect(r.view.filled).toEqual(['z'])
    expect(guess(table('q,class\n1,A\n10,B'), { fill: ['x', 'z'] }, TWO).status).toBe('held')
  })
  it('여러 모델 가운데 문제 있는 것만 멈춘다', () => {
    const r = run('predict', '', {}, { data: [table('x,class\n1,A\n10,B')], model: [train({ ...KNN, name: '하나' }, TRAIN), train({ ...KNN, name: '둘' }, TWO)] }, new Map())
    expect(r.view.preds.map((p: { name: string }) => p.name)).toEqual(['하나'])
    expect(r.view.stopped.map((p: { name: string }) => p.name)).toEqual(['둘'])
    expect(r.summary).toBe('2행 예측 · 모델 1개 멈춤')
  })
  it('특성의 새로운 범주는 몇 행인지 알린다', () => {
    const t = table('x,g,class\n1,가,A\n2,가,A\n9,나,B\n10,나,B')
    expect(guess(table('x,g,class\n1,가,A\n10,다,B\n9,다,B'), {}, t).view.strange).toEqual([{ col: 'g', values: ['다'], rows: 2 }])
  })
  it('모델 평가에서도 같은 기준으로 멈추고 고를 수 있다', () => {
    const go = (s = {}) => run('test', '', { scheme: 'test', ...s }, { data: [TWO], learner: [KNN], test: [table('x,class\n1,A\n10,B')] }, new Map())
    expect(go().status).toBe('held')
    expect(go({ fill: ['z'] }).summary).toBe('정확도 100.0%')
  })
})

describe('나누기 예제', () => {
  const g = EXAMPLES.find(e => e.name === '학습용과 시험용 나누기')!.graph()
  it('나누기 전에 빈칸을 채우지 않는다', () => {
    const into = g.edges.find(e => e.to === g.nodes.find(n => n.type === 'sampler')!.id)!
    expect(g.nodes.find(n => n.id === into.from)!.type).toBe('dataset')
    expect(g.nodes.some(n => n.type === 'impute')).toBe(false)
  })
  const d = run('dataset', '', { id: 'penguins' }, {}, new Map()).outputs.data as Table
  const split = (t: Table) => run('sampler', '', { ...g.nodes.find(n => n.type === 'sampler')!.settings, fixed: true, seed: 42 }, { data: [t] }, new Map()).outputs as { sample: Table; rest: Table }
  it('시험 행의 값을 바꿔도 모델과 채우는 값은 그대로다', () => {
    const a = split(d), held = new Set(a.rest.ids)
    const b = split({ ...d, cols: d.cols.map(c => (c.kind === 'num' ? { ...c, num: c.num.map((v, i) => (held.has(d.ids[i]) ? v * 3 + 7 : v)) } : c)) })
    expect(a.sample.n).toBe(241)
    for (const l of [{ algo: 'tree', name: 'T', maxDepth: 5, minLeaf: 2 } as Learner, KNN]) expect(train(l, b.sample)).toEqual(train(l, a.sample))
    const fill = train(KNN, a.sample).encoder.parts.find(p => p.name === '부리 길이(mm)')!.fill
    expect(fill).toBeCloseTo(43.8221, 3)
  })
  it('교차 검증도 회차마다 학습 행만으로 채우는 값을 구한다', () => {
    const t = takeRows(d, Array.from({ length: d.n }, (_, i) => i).filter(i => i % 8 === 3)), all = Array.from({ length: t.n }, (_, i) => i)
    const r = evaluate([KNN], t, undefined, { scheme: 'loo', folds: 5, trainPct: 70 })
    expect(t.cols.some(c => c.kind === 'num' && c.num.some(v => Number.isNaN(v))) || t.cols.some(c => c.name === '성별' && c.num.some(v => Number.isNaN(v)))).toBe(true)
    expect(Array.from(r.runs[0].predicted)).toEqual(all.map(i => predict(train(KNN, takeRows(t, all.filter(j => j !== i))), takeRows(t, [i])).value[0]))
  })
})
