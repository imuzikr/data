import { expect, test } from 'vitest'
import { align, type Item } from '../src/core/align'
import { renamed } from '../src/core/names'

const bead = (id: string, x: number, y: number): Item => ({ id, x, y, w: 120, h: 110, face: 64 })
const l = [bead('a', 0, 0), bead('b', 40, 300), bead('c', 10, 160)]
const xs = (m: Map<string, { x: number; y: number }>) => ['a', 'b', 'c'].map(i => m.get(i)!)

test('좌우로 맞추면 가로 자리만 바뀐다', () => {
  expect(xs(align(l, 'left'))).toEqual([{ x: 0, y: 0 }, { x: 0, y: 300 }, { x: 0, y: 160 }])
  expect(xs(align(l, 'center')).map(p => p.x)).toEqual([20, 20, 20])
  expect(xs(align(l, 'right')).map(p => p.x)).toEqual([40, 40, 40])
})
test('크기가 다르면 가운데끼리 맞고, 위젯은 이름표를 빼고 그림으로 맞춘다', () => {
  const m = align([bead('a', 0, 0), { id: 'b', x: 300, y: 20, w: 200, h: 100 }], 'middle')
  expect(m.get('a')!.y + 32).toBe(m.get('b')!.y + 50)
})
test('맞춘 뒤 겹치면 순서대로 벌린다', () => {
  const p = xs(align([bead('a', 0, 0), bead('b', 400, 5), bead('c', 200, 2)], 'left'))
  expect(p.map(q => q.x)).toEqual([0, 0, 0])
  expect(p[2].y).toBe(134)
  expect(p[1].y).toBe(268)
})
test('간격을 고르게 하면 양 끝은 그대로다', () => {
  const p = xs(align(l, 'down'))
  expect([p[0].y, p[2].y, p[1].y]).toEqual([0, 150, 300])
  expect(p.map(q => q.x)).toEqual([0, 40, 10])
})
test('예전 기본 이름에 번호만 붙은 것은 새 이름이 된다', () => {
  expect(renamed('데이터 표 (1)')).toBe('데이터 테이블 (1)')
  expect(renamed('범주를 숫자로 (2)')).toBe('범주 인코딩 (Continuize) (2)')
  expect(renamed('묶어서 계산 (1)')).toBe('그룹별 집계 (Group by) (1)')
  expect(renamed('계산 열 만들기')).toBe('수식')
  expect(renamed('데이터 표 정리')).toBe('데이터 표 정리')
})
