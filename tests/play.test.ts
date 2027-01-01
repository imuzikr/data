import { describe, expect, it } from 'vitest'
import { inside, pack, squares } from '../src/core/play'
import { linreg } from '../src/core/stats'
import type { Table } from '../src/core/table'
import { Scheduler } from '../src/engine/scheduler'
import type { Graph, NodeState } from '../src/engine/types'
import { SPEC } from '../src/engine/widgets'

describe('선 맞추기', () => {
  it('어떤 선도 컴퓨터의 선보다 오차 제곱의 합이 작지 않다', () => {
    const x = [1, 2, 3, 4, 5, 6], y = [2.1, 3.9, 6.2, 7.8, 10.1, 11.7], f = linreg(x, y), best = squares(x, y, { a: f.slope, b: f.intercept })
    expect(squares(x, y, { a: 2, b: 0 })).toBeCloseTo(0.01 + 0.01 + 0.04 + 0.04 + 0.01 + 0.09, 10)
    for (const da of [-0.1, 0, 0.1]) for (const db of [-0.3, 0, 0.3]) expect(squares(x, y, { a: f.slope + da, b: f.intercept + db })).toBeGreaterThanOrEqual(best - 1e-12)
    expect(squares([1, NaN, 3], [1, 2, NaN], { a: 1, b: 0 })).toBe(0)
  })
  it('손잡이는 보이는 구간 안에 놓인다', () => {
    expect(inside({ a: 1, b: 0 }, [0, 10], [2, 5])).toEqual([2, 5])
    expect(inside({ a: -1, b: 10 }, [0, 10], [2, 5])).toEqual([5, 8])
    expect(inside({ a: 0, b: 3 }, [0, 10], [2, 5])).toEqual([0, 10])
    expect(inside({ a: 0, b: 9 }, [0, 10], [2, 5])).toBeNull()
  })
})
describe('점 쌓기', () => {
  it('점이 서로 겹치지 않고 높이를 넘지 않는다', () => {
    const px = Array.from({ length: 120 }, (_, i) => 100 + ((i * 37) % 100)), { r, x, y } = pack(px, 300)
    for (let i = 0; i < px.length; i++) {
      expect(y[i] + r).toBeLessThanOrEqual(300.001)
      expect(Math.abs(x[i] - px[i])).toBeLessThanOrEqual(r + 1e-9)
      for (let j = 0; j < i; j++) expect(Math.hypot(x[i] - x[j], y[i] - y[j])).toBeGreaterThanOrEqual(2 * r - 1e-6)
    }
  })
})
describe('같은 행 알아보기', () => {
  it('거르고 바꾼 표는 처음 표와 같은 행으로, 새로 만든 표와 다른 데이터는 다른 행으로 본다', async () => {
    const node = (id: string, type: string, s = {}) => ({ id, type, x: 0, y: 0, settings: { ...structuredClone(SPEC[type].defaults), ...s } })
    const edge = (from: string, to: string, out = 'data', i = 'data') => ({ id: from + to + i, from, out, to, in: i })
    const g: Graph = {
      nodes: [node('d', 'dataset', { id: 'penguins' }), node('e', 'dataset', { id: 'penguins' }), node('r', 'sampler'), node('i', 'impute'), node('c', 'continuize'), node('k', 'kmeans'), node('g', 'groupby', { keys: ['종'] }), node('s', 'merge', { way: 'stack' }), ...'rickgsde'.split('').map(x => node(`t${x}`, 'table'))],
      edges: [edge('d', 'r'), edge('r', 'i', 'sample'), edge('i', 'c'), edge('c', 'k'), edge('d', 'g'), edge('d', 's'), edge('e', 's', 'data', 'extra'), edge('r', 'tr', 'sample'), ...'ickgsde'.split('').map(x => edge(x, `t${x}`))],
    }
    const state: Record<string, NodeState> = {}
    await new Scheduler((id, s) => { state[id] = s }).update(g, () => false, async () => {})
    const root = (k: string) => (state[`t${k}`].view.table as Table).root
    expect(root('d')).toBeTruthy()
    for (const k of 'rick') expect(root(k), k).toBe(root('d'))
    for (const k of 'gse') expect(root(k), k).not.toBe(root('d'))
    expect(new Set([...'gse'].map(root)).size).toBe(3)
  })
})
