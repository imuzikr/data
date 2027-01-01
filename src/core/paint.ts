import { catCol, numCol, type Table } from './table'
import { rng } from './stats'

/** [x, y, 무리 번호]. 좌표는 0에서 100 사이다. */
export type Dot = [number, number, number]
export const DOTS = 2000
export const GROUPS = ['가', '나', '다', '라']
const inBox = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 10) / 10
export const dot = (x: number, y: number, k: number): Dot => [inBox(x), inBox(y), k]

export const readDots = (v: unknown): Dot[] => (Array.isArray(v) ? v : []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Number.isInteger(p[2]) && p[2] >= 0 && p[2] < GROUPS.length).slice(0, DOTS).map(p => dot(p[0], p[1], p[2]))

/** 가운데에 많이, 가장자리에 적게 흩뿌린 한 점 */
export function near(x: number, y: number, r: number, k: number, q: () => number): Dot {
  const a = q() * 2 * Math.PI, d = (r / 2) * Math.sqrt(-2 * Math.log(1 - q() * 0.95))
  return dot(x + d * Math.cos(a), y + d * Math.sin(a), k)
}
/** 무리를 넣으면 무리가 맞힐 목표가 되고, 넣지 않으면 x와 y만 나간다. */
export function dotTable(name: string, dots: Dot[], group: boolean): Table | null {
  if (!dots.length) return null
  const used = GROUPS.map((_, k) => k).filter(k => dots.some(d => d[2] === k)), at = new Map(used.map((k, i) => [k, i]))
  const cols = [numCol('x', dots.map(d => d[0])), numCol('y', dots.map(d => d[1]))]
  if (group) cols.push(catCol('무리', dots.map(d => at.get(d[2])!), used.map(k => GROUPS[k]), 'target'))
  return { name, n: dots.length, cols, ids: Int32Array.from(dots, (_, i) => i) }
}

export const SHAPES: [string, () => Dot[]][] = [
  ['두 무리', () => { const q = rng(3); return [...Array(80)].map((_, i) => (i % 2 ? near(68, 65, 24, 1, q) : near(32, 35, 24, 0, q))) }],
  ['세 무리', () => { const q = rng(5); return [...Array(120)].map((_, i) => near([26, 74, 50][i % 3], [30, 32, 74][i % 3], 20, i % 3, q)) }],
  ['가운데와 고리', () => { const q = rng(7); return [...Array(140)].map((_, i) => { if (i % 2) return near(50, 50, 16, 0, q); const a = q() * 2 * Math.PI, r = 35 + (q() - 0.5) * 9; return dot(50 + r * Math.cos(a), 50 + r * Math.sin(a), 1) }) }],
  ['곧은 줄', () => { const q = rng(9); return [...Array(60)].map(() => { const x = 6 + q() * 88; return dot(x, 15 + 0.7 * x + (q() + q() + q() - 1.5) * 14, 0) }) }],
]
