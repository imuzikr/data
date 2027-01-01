import type { GEdge, GNode } from '../engine/types'
import type { Corner, Note, Size } from './notes'

export interface Point { x: number; y: number }
export interface Rect extends Point { w: number; h: number }

/** 계산에 쓰이는 것이 바뀌었는지. 자리만 바뀐 것은 아니다. */
export function analysisChanged(a: { nodes: GNode[]; edges: GEdge[] }, b: { nodes: GNode[]; edges: GEdge[] }): boolean {
  const same = <T>(p: T[], q: T[], keys: (keyof T)[]) => p === q || (p.length === q.length && p.every((x, i) => x === q[i] || keys.every(k => x[k] === q[i][k])))
  return !same(a.nodes, b.nodes, ['id', 'type', 'settings', 'title']) || !same(a.edges, b.edges, ['id', 'from', 'to', 'out', 'in'])
}

/** 영역에 든 모든 것. 위젯에 붙은 메모도 함께 센다. */
export function inside(area: Note, notes: Note[]): string[] {
  const m = new Set(area.memberIds)
  return [...m, ...notes.filter(n => n.anchorId && m.has(n.anchorId)).map(n => n.id)]
}
/** 함께 옮길 것. areas에 든 영역은 내용까지, 위젯은 붙은 메모까지 옮긴다. 각각 한 번씩만 들어간다. */
export function carried(ids: Iterable<string>, areas: Iterable<string>, notes: Note[]): Set<string> {
  const out = new Set(ids), whole = new Set(areas)
  for (const a of notes) if (whole.has(a.id)) for (const i of a.memberIds ?? []) out.add(i)
  for (const n of notes) if (n.anchorId && out.has(n.anchorId)) out.add(n.id)
  return out
}
export const areaOf = (id: string, notes: Note[]) => notes.find(n => n.memberIds?.includes(id))

/** 위젯이 지워진 뒤의 메모. 붙어 있던 메모는 그 자리에 남고, 영역에 있었으면 영역에 남는다. */
export function mend(notes: Note[], nodes: Set<string>): Note[] {
  const loose = new Map(notes.filter(n => n.anchorId && !nodes.has(n.anchorId)).map(n => [n.id, n.anchorId!]))
  const there = new Set([...nodes, ...notes.map(n => n.id)])
  let changed = false
  const next = notes.map(n => {
    if (loose.has(n.id)) { changed = true; const { anchorId, ...rest } = n; return rest }
    if (!n.memberIds) return n
    const gain = [...loose].filter(([, w]) => n.memberIds!.includes(w)).map(([i]) => i), keep = n.memberIds.filter(i => there.has(i))
    if (!gain.length && keep.length === n.memberIds.length) return n
    changed = true
    return { ...n, memberIds: [...keep, ...gain] }
  })
  return changed ? next : notes
}
/** 메모를 위젯에 붙이거나(id) 뗀다(null). 떼면 위젯이 있던 영역에 남는다. */
export function anchor(notes: Note[], id: string, to: string | null): Note[] {
  const old = notes.find(n => n.id === id)?.anchorId, home = old && areaOf(old, notes)
  return notes.map(n => {
    if (n.id === id) { const { anchorId, ...rest } = n; return to ? { ...rest, anchorId: to } : rest }
    if (to && n.memberIds?.includes(id)) return { ...n, memberIds: n.memberIds.filter(i => i !== id) }
    return !to && home && n.id === home.id ? { ...n, memberIds: [...n.memberIds!, id] } : n
  })
}
/** 영역에 넣는다. 한 항목은 한 영역에만 든다. 영역과 붙은 메모는 넣지 않는다. */
export function join(notes: Note[], area: string, ids: string[]): Note[] {
  const skip = new Set(notes.filter(n => n.kind === 'area' || n.anchorId).map(n => n.id)), add = new Set(ids.filter(i => !skip.has(i)))
  return notes.map(n => (n.id === area ? { ...n, memberIds: [...new Set([...(n.memberIds ?? []), ...add])] } : n.memberIds?.some(i => add.has(i)) ? { ...n, memberIds: n.memberIds.filter(i => !add.has(i)) } : n))
}
export const leave = (notes: Note[], ids: string[]): Note[] => notes.map(n => (n.memberIds?.some(i => ids.includes(i)) ? { ...n, memberIds: n.memberIds.filter(i => !ids.includes(i)) } : n))

/** 복제한 메모. map에 함께 복제한 것들의 새 id가 있으면 붙은 곳과 묶음을 새것으로 잇는다. 답과 체크는 비운다. */
export function twinNote(n: Note, map: Map<string, string>): Note {
  const { checked, collapsed, ...m } = structuredClone(n)
  if (m.answer !== undefined) m.answer = ''
  if (m.anchorId) m.anchorId = map.get(m.anchorId) ?? m.anchorId
  if (m.memberIds) m.memberIds = m.memberIds.flatMap(i => map.get(i) ?? [])
  return { ...m, id: map.get(n.id)!, x: n.x + 40, y: n.y + 60 }
}

export const holds = (a: Rect, b: Rect) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h

/* ── 접은 영역 ───────────────────────────────────── */

export const FOLD = { w: 230, h: 92 }, ICON = 48
export const shown = (n: Note) => (!n.collapsed ? { w: n.w, h: n.h } : n.kind === 'area' ? FOLD : { w: ICON, h: ICON })
/** 접은 영역이 감추는 것과, 경계를 넘는 선을 어디에 이어 그릴지 */
export function folding(notes: Note[], edges: GEdge[]) {
  const into = new Map<string, string>()
  for (const a of notes) if (a.collapsed) for (const i of inside(a, notes)) into.set(i, a.id)
  const seen = new Set<string>(), through: { id: string; from: string; to: string; edge: GEdge }[] = [], count = new Map<string, { in: number; out: number }>()
  const bump = (id: string, k: 'in' | 'out') => { const c = count.get(id) ?? { in: 0, out: 0 }; c[k]++; count.set(id, c) }
  const plain = edges.filter(e => {
    const a = into.get(e.from), b = into.get(e.to)
    if (!a && !b) return true
    if (a === b) return false
    if (a) bump(a, 'out')
    if (b) bump(b, 'in')
    const from = a ?? e.from, to = b ?? e.to
    if (!seen.has(from + to)) { seen.add(from + to); through.push({ id: `fold-${e.id}`, from, to, edge: e }) }
    return false
  })
  return { into, plain, through, count }
}

/* ── 메모와 위젯을 잇는 점선 ─────────────────────── */

export type Side = 'left' | 'right' | 'top' | 'bottom'
/** 메모(a)에서 위젯(b)으로 가는 선의 두 끝과 나가는 쪽. 위젯의 양옆은 데이터가 드나드는 자리라서 위나 아래에 잇는다. */
export function tie(a: Rect, b: Rect): { a: Point; from: Side; b: Point; to: Side } {
  const x = b.x + b.w / 2, above = a.y + a.h <= b.y, below = a.y >= b.y + b.h, over = x > a.x + 8 && x < a.x + a.w - 8
  const from: Side = over && above ? 'bottom' : over && below ? 'top' : x >= a.x + a.w / 2 ? 'right' : 'left'
  return { a: sidePoint(a, from), from, b: { x, y: below ? b.y + b.h + 2 : b.y - 3 }, to: below ? 'bottom' : 'top' }
}
export const sidePoint = (r: Rect, s: Side): Point => ({ x: s === 'left' ? r.x : s === 'right' ? r.x + r.w : r.x + r.w / 2, y: s === 'top' ? r.y : s === 'bottom' ? r.y + r.h : r.y + r.h / 2 })

/* ── 화살표 ──────────────────────────────────────── */

/** 화살표 상자의 여백. 가로나 세로로 곧은 화살표도 상자에 넓이가 있게 한다. */
export const PAD = 14
export function ends(n: Rect & { head?: Corner }): { tail: Point; head: Point } {
  const l = n.x + PAD, r = n.x + n.w - PAD, t = n.y + PAD, b = n.y + n.h - PAD, c = n.head ?? 'br'
  const right = c[1] === 'r', low = c[0] === 'b'
  return { head: { x: right ? r : l, y: low ? b : t }, tail: { x: right ? l : r, y: low ? t : b } }
}
export function spanned(tail: Point, head: Point): Rect & { head: Corner } {
  const x = Math.round(Math.min(tail.x, head.x)), y = Math.round(Math.min(tail.y, head.y))
  return { x: x - PAD, y: y - PAD, w: Math.round(Math.abs(tail.x - head.x)) + 2 * PAD, h: Math.round(Math.abs(tail.y - head.y)) + 2 * PAD, head: `${head.y >= tail.y ? 'b' : 't'}${head.x >= tail.x ? 'r' : 'l'}` }
}
const SHAFT: Record<Size, [number, number]> = { sm: [6, 18], md: [10, 28], lg: [17, 44] }
/** 꼬리는 가늘고 머리 쪽이 굵은 화살표의 모양 */
export function arrowPath(a: Point, b: Point, size: Size = 'md'): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = Math.min(1, len / (SHAFT[size][1] * 2)), [thick, wide] = SHAFT[size].map(v => v * k)
  const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len, long = wide * 1.05
  const at = (d: number, s: number) => `${(a.x + ux * d - uy * s).toFixed(1)} ${(a.y + uy * d + ux * s).toFixed(1)}`
  const neck = len - long * 0.82, tail = thick * 0.14
  return `M${at(0, -tail)}L${at(neck, -thick / 2)}L${at(len - long, -wide / 2)}L${at(len, 0)}L${at(len - long, wide / 2)}L${at(neck, thick / 2)}L${at(0, tail)}Z`
}
