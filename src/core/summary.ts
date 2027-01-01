import { uniqueName } from './names'
import { extent, mean, present, quantile, sd } from './stats'
import { catCol, cell, numCol, type Column, type Table } from './table'

export type Stat = 'count' | 'mean' | 'median' | 'sum' | 'min' | 'max'
export const STATS: [Stat, string][] = [['mean', '평균'], ['median', '중앙값'], ['sum', '합계'], ['max', '최댓값'], ['min', '최솟값'], ['count', '행 수']]

/** 열의 값을 무리로 본다. 범주는 정해진 순서, 글자는 나온 순서, 숫자는 크기 순서다. 비어 있으면 -1. */
export function groupsOf(c: Column, n: number): { names: string[]; code: Int32Array } {
  if (c.kind === 'cat') {
    const seen = new Set(present(c.num))
    const to = new Map<number, number>()
    const names = c.cats.filter((_, k) => seen.has(k) && !!to.set(k, to.size))
    return { names, code: Int32Array.from({ length: n }, (_, i) => to.get(c.num[i]) ?? -1) }
  }
  const at = new Map<string, number>()
  if (c.kind === 'num') for (const v of [...new Set(present(c.num))].sort((a, b) => a - b)) at.set(String(+v.toPrecision(12)), at.size)
  else for (const v of c.text) if (v.trim() && !at.has(v)) at.set(v, at.size)
  return { names: [...at.keys()], code: Int32Array.from({ length: n }, (_, i) => at.get(cell(c, i)) ?? -1) }
}

export interface Cell { n: number; value: number; sd: number }
export const NONE: Cell = { n: 0, value: NaN, sd: NaN }
function summarize(v: number[], rows: number, stat: Stat): Cell {
  if (stat === 'count') return { n: rows, value: rows, sd: NaN }
  if (!v.length) return NONE
  const m = mean(v)
  const value = stat === 'mean' ? m : stat === 'median' ? quantile([...v].sort((a, b) => a - b), 0.5) : stat === 'sum' ? m * v.length : extent(v)[stat === 'min' ? 0 : 1]
  return { n: v.length, value, sd: sd(v, m) }
}

/** 무리(가로)와 나눔(색)마다 값 하나씩. cells[무리][나눔] */
export function summary(t: Table, x: Column, y: Column | undefined, stat: Stat, by?: Column) {
  const gx = groupsOf(x, t.n), gb = by && groupsOf(by, t.n)
  const K = gb?.names.length ?? 1
  const all = Array.from({ length: gx.names.length * K }, () => [] as number[])
  const rows = new Int32Array(all.length)
  for (let i = 0; i < t.n; i++) {
    const a = gx.code[i], b = gb ? gb.code[i] : 0
    if (a < 0 || b < 0) continue
    rows[a * K + b]++
    if (y && !Number.isNaN(y.num[i])) all[a * K + b].push(y.num[i])
  }
  return { names: gx.names, parts: gb?.names ?? [], cells: gx.names.map((_, a) => Array.from({ length: K }, (_, b) => (rows[a * K + b] ? summarize(all[a * K + b], rows[a * K + b], y ? stat : 'count') : NONE))) }
}

const DAY = /^(\d{4})[-./년]\s?(\d{1,2})(?:[-./월]\s?(\d{1,2})일?\.?)?월?(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/
/** 2024-03-01, 2024.3, 2024년 3월 1일 꼴을 읽는다. 날짜가 아니면 NaN */
export function readDate(s: string): number {
  const m = DAY.exec(s.trim())
  if (!m || +m[2] < 1 || +m[2] > 12 || (m[3] && (+m[3] < 1 || +m[3] > 31))) return NaN
  return Date.UTC(+m[1], +m[2] - 1, +(m[3] ?? 1), +(m[4] ?? 0), +(m[5] ?? 0))
}

export interface Line { name: string; points: { x: number; y: number; n: number; lo: number; hi: number }[] }
export interface Scale { kind: 'num' | 'date' | 'name'; names: string[] }
/** 가로축 값. 날짜로 읽히면 날짜로, 아니면 나온 순서대로 놓는다. x가 없으면 행 순서다. */
export function along(t: Table, x?: Column): { at: Float64Array; scale: Scale } {
  if (!x) return { at: Float64Array.from({ length: t.n }, (_, i) => i + 1), scale: { kind: 'num', names: [] } }
  if (x.kind === 'num') return { at: x.num, scale: { kind: 'num', names: [] } }
  const text = Array.from({ length: t.n }, (_, i) => cell(x, i))
  const d = Float64Array.from(text, readDate)
  if (text.every((v, i) => v === '' || !Number.isNaN(d[i])) && text.some(v => v !== '')) return { at: d, scale: { kind: 'date', names: [] } }
  const g = x.kind === 'cat' && x.cats.every(c => /^\D*\d/.test(c)) ? groupsOf(x, t.n) : groupsOf({ ...x, kind: 'text', text }, t.n)
  return { at: Float64Array.from(g.code, v => (v < 0 ? NaN : v)), scale: { kind: 'name', names: g.names } }
}
/** 같은 가로 위치에 행이 여럿이면 평균을 잇고, 가장 작은 값과 큰 값을 함께 남긴다. */
export function lines(t: Table, at: Float64Array, y: Column, by?: Column): Line[] {
  const g = by && groupsOf(by, t.n)
  return (g?.names ?? [y.name]).map((name, k) => {
    const m = new Map<number, number[]>()
    for (let i = 0; i < t.n; i++) {
      if (Number.isNaN(at[i]) || Number.isNaN(y.num[i]) || (g && g.code[i] !== k)) continue
      const l = m.get(at[i])
      l ? l.push(y.num[i]) : m.set(at[i], [y.num[i]])
    }
    return { name, points: [...m].sort((a, b) => a[0] - b[0]).map(([x, v]) => { const [lo, hi] = extent(v); return { x, y: mean(v), n: v.length, lo, hi } }) }
  })
}

export interface ColumnStat { name: string; kind: Column['kind']; role: Column['role']; n: number; missing: number; mean: number; median: number; sd: number; min: number; max: number; mode: string; distinct: number; /** 작은 그림의 막대. 목표가 범주면 범주마다 나눈다. */ bars: number[][]; names: string[] }
/** 열마다의 요약과 작은 분포 그림 */
export function columnStats(t: Table, color?: Column): ColumnStat[] {
  const K = color ? color.cats.length + 1 : 1
  const shade = (i: number) => (color ? (Number.isNaN(color.num[i]) ? K - 1 : color.num[i]) : 0)
  return t.cols.map(c => {
    const g = c.kind === 'num' ? null : groupsOf(c, t.n)
    const v = c.kind === 'num' ? present(c.num) : []
    const known = g ? g.code.reduce((s, x) => s + +(x >= 0), 0) : v.length
    const size = g ? g.names.map(() => 0) : []
    if (g) for (const x of g.code) if (x >= 0) size[x]++
    const top = size.length ? size.indexOf(size.reduce((a, b) => Math.max(a, b), 0)) : -1
    const s = [...v].sort((a, b) => a - b)
    const [lo, hi] = extent(v)
    const B = c.kind === 'num' ? Math.min(12, new Set(v).size) : Math.min(12, size.length)
    const bars = Array.from({ length: B }, () => new Array<number>(K).fill(0))
    // 글자 열은 값이 거의 다 달라서 그림이 뜻이 없다.
    if (B && c.kind !== 'text') for (let i = 0; i < t.n; i++) {
      const k = g ? g.code[i] : Number.isNaN(c.num[i]) ? -1 : Math.min(B - 1, Math.floor(((c.num[i] - lo) / (hi - lo || 1)) * B))
      if (k >= 0 && k < B) bars[k][shade(i)]++
    }
    const m = v.length ? mean(v) : NaN
    return {
      name: c.name, kind: c.kind, role: c.role, n: known, missing: t.n - known, mean: m, median: v.length ? quantile(s, 0.5) : NaN, sd: v.length ? sd(v, m) : NaN,
      min: v.length ? lo : NaN, max: v.length ? hi : NaN, mode: top >= 0 ? g!.names[top] : '', distinct: g ? size.length : new Set(v).size, bars: c.kind === 'text' ? [] : bars, names: g ? g.names.slice(0, B) : [],
    }
  })
}

/** 기준 열의 값이 모두 같은 행끼리 모아 열마다 값을 구한다. */
export function groupBy(t: Table, keys: Column[], values: Column[], stats: Stat[]): Table {
  const g = keys.map(c => groupsOf(c, t.n))
  const at = new Map<string, number[]>()
  for (let i = 0; i < t.n; i++) {
    if (g.some(x => x.code[i] < 0)) continue
    const k = g.map(x => x.code[i]).join()
    const l = at.get(k)
    l ? l.push(i) : at.set(k, [i])
  }
  const list = [...at].map(([k, rows]) => ({ code: k.split(',').map(Number), rows })).sort((a, b) => { for (let j = 0; j < keys.length; j++) if (a.code[j] !== b.code[j]) return a.code[j] - b.code[j]; return 0 })
  const taken = new Set<string>()
  const name = (n: string) => { const x = uniqueName(n, taken); taken.add(x); return x }
  const cols: Column[] = keys.map((c, j) => ({ ...(c.kind === 'num' ? numCol(c.name, list.map(r => c.num[r.rows[0]])) : catCol(c.name, list.map(r => r.code[j]), g[j].names)), name: name(c.name) }))
  if (stats.includes('count')) cols.push(numCol(name('행 수'), list.map(r => r.rows.length)))
  for (const c of values) for (const [s, label] of STATS) if (s !== 'count' && stats.includes(s)) cols.push(numCol(name(`${c.name} ${label}`), list.map(r => summarize(r.rows.map(i => c.num[i]).filter(v => !Number.isNaN(v)), r.rows.length, s).value)))
  return { name: t.name, n: list.length, cols, ids: Int32Array.from(list, (_, i) => i) }
}

/** 점마다 종 모양을 얹어 더한 밀도(가우스 커널). 폭은 스콧의 방법에 wide를 곱한다. */
export function density(v: number[], wide: number, lo: number, hi: number, steps = 80): number[] {
  const n = v.length, m = mean(v), s = Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / Math.max(1, n - 1))
  const h = (s || (hi - lo) / 20 || 1) * n ** -0.2 * wide
  return Array.from({ length: steps + 1 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / steps
    let d = 0
    for (const a of v) d += Math.exp(-((x - a) ** 2) / (2 * h * h))
    return d / (n * h * Math.sqrt(2 * Math.PI))
  })
}
