import { describe, expect, it } from 'vitest'
import { Scheduler } from '../src/engine/scheduler'
import type { Graph, NodeState } from '../src/engine/types'
import { SPEC, pairings } from '../src/engine/widgets'

const node = (id: string, type: string, s = {}) => ({ id, type, x: 0, y: 0, settings: { ...structuredClone(SPEC[type].defaults), ...s } })
const edge = (from: string, out: string, to: string, i: string) => ({ id: `${from}${out}${to}${i}`, from, out, to, in: i })
function setup() {
  const state: Record<string, NodeState> = {}
  let ran: string[] = []
  const s = new Scheduler((id, st) => { state[id] = st; if (st.status === 'running') ran.push(id) })
  return { s, state, go: async (g: Graph) => { ran = []; await s.update(g, () => false, async () => {}); return ran } }
}
const base = (): Graph => ({
  nodes: [node('c', 'confusion'), node('t', 'test'), node('l', 'tree'), node('d', 'dataset'), node('p', 'scatter'), node('b', 'table')],
  edges: [edge('t', 'eval', 'c', 'eval'), edge('d', 'data', 't', 'data'), edge('l', 'learner', 't', 'learner'), edge('d', 'data', 'p', 'data'), edge('p', 'selected', 'b', 'data')],
})

describe('워크플로 엔진', () => {
  it('순서대로 계산하고, 바뀐 위젯과 그 뒤만 다시 계산한다', async () => {
    const { go, state } = setup()
    const g = base()
    expect(new Set(await go(g))).toEqual(new Set(['d', 't', 'l', 'p', 'c']))
    expect(state.t.summary).toMatch(/^정확도 9/)
    expect(state.b.status).toBe('waiting')
    expect(await go(g)).toEqual([])
    g.nodes.find(n => n.id === 'p')!.settings = { sel: [0, 5] }
    expect(await go(g)).toEqual(['p', 'b'])
    expect(state.b.view.table.n).toBe(2)
    g.nodes.find(n => n.id === 'l')!.settings.maxDepth = 1
    expect((await go(g)).sort()).toEqual(['c', 'l', 't'])
  })
  it('연결을 끊으면 뒤쪽 결과를 비운다', async () => {
    const { go, state } = setup()
    const g = base()
    await go(g)
    g.edges = g.edges.filter(e => e.from !== 'd')
    await go(g)
    expect(state.t.status).toBe('waiting')
    expect(state.c.status).toBe('waiting')
  })
  it('오류는 해당 위젯에만 남고 이유를 설명한다', async () => {
    const { go, state } = setup()
    await go({ nodes: [node('d', 'dataset', { id: 'study' }), node('l', 'logistic')], edges: [edge('d', 'data', 'l', 'data')] })
    expect(state.l.status).toBe('error')
    expect(state.l.summary).toContain('선형 회귀')
  })
  it('예측 결과에 답과 확률이 붙고 행 조건이 동작한다', async () => {
    const { go, state } = setup()
    await go({
      nodes: [node('d', 'dataset', { id: 'penguins' }), node('r', 'rows', { conds: [{ col: '성별', op: '=', value: '암컷' }, { col: '몸무게(g)', op: '>', value: '4000' }] }), node('l', 'knn'), node('p', 'predict')],
      edges: [edge('d', 'data', 'l', 'data'), edge('d', 'data', 'r', 'data'), edge('r', 'match', 'p', 'data'), edge('l', 'model', 'p', 'model')],
    })
    expect(state.p.view.added).toHaveLength(4)
    // 오차는 1에서 정답의 확률을 뺀 값이다.
    const { table: pt, preds: [pr] } = state.p.view
    const y = pt.cols.find((c: any) => c.role === 'target')
    for (let i = 0; i < pt.n; i++) expect(pr.error[i]).toBeCloseTo(1 - pt.cols.find((c: any) => c.name === pr.cols[1 + pr.cats.indexOf(y.cats[y.num[i]])]).num[i], 9)
    expect(state.p.view.table.n).toBe(state.r.view.match)
    expect(state.p.view.scores[0].scores.ca).toBeGreaterThan(0.95)
  })
  it('값을 정하지 않은 조건은 행을 거르지 않는다', async () => {
    const { go, state } = setup()
    const rows = async (...conds: object[]) => { await go({ nodes: [node('d', 'dataset', { id: 'penguins' }), node('r', 'rows', { conds })], edges: [edge('d', 'data', 'r', 'data')] }); return state.r.view.match }
    const blank = [{ col: '몸무게(g)', op: '>', value: '' }, { col: '몸무게(g)', op: '사이', value: '1', value2: '' }, { col: '섬', op: '=', value: '' }]
    expect(await rows(...blank)).toBe(344)
    expect(await rows(...blank, { col: '종', op: '=', value: '아델리' })).toBe(152)
  })
  it('연결 방법을 알맞게 고른다', () => {
    expect(pairings('dataset', 'test')[0].in.id).toBe('data')
    expect(pairings('tree', 'test')[0].out.id).toBe('learner')
    expect(pairings('tree', 'predict')[0].out.id).toBe('model')
    expect(pairings('dataset', 'treeview')).toHaveLength(0)
  })
})
