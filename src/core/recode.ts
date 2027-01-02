import { uniqueName } from './names'
import { extent, mean, present, sd } from './stats'
import { catCol, fmt, numCol, type Column, type Table } from './table'

/* ── 범주 인코딩 (Continuize) ───────────────────────────────── */

export type CatWay = 'onehot' | 'drop' | 'order' | 'keep' | 'remove'
export type NumWay = 'keep' | 'std' | 'unit'
export interface RecodeSettings { cat: CatWay; num: NumWay; by: Record<string, string> }
export const wayOf = (c: Column, s: RecodeSettings) => (s.by[c.name] || (c.kind === 'cat' ? s.cat : s.num)) as CatWay | NumWay

/** 특성만 바꾼다. 목표와 메타는 그대로 지나간다. */
export function continuize(t: Table, s: RecodeSettings) {
  const taken = new Set(t.cols.map(c => c.name))
  const made: { name: string; kind: 'num' | 'cat'; way: string; into: string[] }[] = []
  const cols = t.cols.flatMap((c): Column[] => {
    if (c.role !== 'feature' || c.kind === 'text') return [c]
    const way = wayOf(c, s)
    const note = (into: string[]) => made.push({ name: c.name, kind: c.kind as 'num' | 'cat', way, into })
    if (c.kind === 'num') {
      const v = present(c.num)
      const [a, b] = way === 'std' ? [mean(v), sd(v)] : way === 'unit' ? [extent(v)[0], extent(v)[1] - extent(v)[0]] : [0, 1]
      note([c.name])
      return v.length && way !== 'keep' ? [{ ...c, num: c.num.map(x => (x - a) / (b > 1e-12 ? b : 1)) }] : [c]
    }
    if (way === 'remove') { note([]); return [] }
    if (way === 'keep') { note([c.name]); return [c] }
    if (way === 'order') { note(c.cats.map((k, i) => `${k} → ${i}`)); return [numCol(c.name, c.num)] }
    const out = c.cats.slice(way === 'drop' ? 1 : 0).map((k, i) => {
      const name = uniqueName(`${c.name}=${k}`, taken)
      taken.add(name)
      const code = i + (way === 'drop' ? 1 : 0)
      return numCol(name, c.num.map(v => (Number.isNaN(v) ? NaN : +(v === code))))
    })
    note(out.map(x => x.name))
    return out
  })
  return { table: { ...t, cols }, made }
}

/* ── 구간 나누기 ─────────────────────────────────── */

export type CutWay = 'width' | 'freq' | 'custom' | 'keep'
export interface CutSettings { way: 'width' | 'freq'; k: number; by: Record<string, { way: CutWay; k: number; cuts: string; names?: string }> }

/** 경계를 정한다. 구간은 경계값을 포함해 그 위쪽이다. */
export function cutPoints(c: Column, way: CutWay, k: number, text = ''): number[] {
  const v = present(c.num).sort((a, b) => a - b)
  if (!v.length || way === 'keep') return []
  if (way === 'custom') return [...new Set(text.split(/[,\s]+/).filter(x => x !== '').map(Number).filter(Number.isFinite))].sort((a, b) => a - b)
  const [a, z] = extent(v)
  if (a === z) return []
  if (way === 'width') return Array.from({ length: k - 1 }, (_, i) => a + ((z - a) * (i + 1)) / k)
  // 같은 값이 두 구간으로 갈라지지 않도록, 값이 바뀌는 곳 가운데 목표에 가장 가까운 곳을 고른다.
  const gaps: number[] = []
  for (let i = 1; i < v.length; i++) if (v[i] > v[i - 1]) gaps.push(i)
  const at = new Set<number>()
  for (let j = 1; j < k; j++) { const want = (v.length * j) / k; at.add(gaps.reduce((b, g) => (Math.abs(g - want) < Math.abs(b - want) ? g : b))) }
  return [...at].sort((a, b) => a - b).map(i => (v[i - 1] + v[i]) / 2)
}
export function discretize(t: Table, s: CutSettings) {
  const info: { name: string; role: Column['role']; way: CutWay; cuts: number[]; names: string[]; sizes: number[] }[] = []
  const cols = t.cols.map(c => {
    if (c.kind !== 'num') return c
    const o = s.by[c.name]
    const way = o?.way ?? (c.role === 'feature' ? s.way : 'keep')
    const cuts = cutPoints(c, way, o?.k ?? s.k, o?.cuts)
    if (way === 'keep' || !cuts.length) { info.push({ name: c.name, role: c.role, way, cuts, names: [], sizes: [] }); return c }
    // 줄여 적은 경계가 서로 같아 보이면 자릿수를 늘린다.
    let d = 3
    while (d < 12 && new Set(cuts.map(x => fmt(x, d))).size < cuts.length) d++
    const q = cuts.map(x => fmt(x, d))
    const own = (o?.names ?? '').split(',').map(x => x.trim()).filter(x => x)
    const names = own.length === cuts.length + 1 && new Set(own).size === own.length ? own : [`${q[0]} 미만`, ...q.slice(1).map((b, i) => `${q[i]} ~ ${b}`), `${q[q.length - 1]} 이상`]
    const sizes = names.map(() => 0)
    const code = c.num.map(v => { if (Number.isNaN(v)) return NaN; let k = 0; while (k < cuts.length && v >= cuts[k]) k++; sizes[k]++; return k })
    info.push({ name: c.name, role: c.role, way, cuts, names, sizes })
    return catCol(c.name, code, names, c.role)
  })
  return { table: { ...t, cols }, info }
}
