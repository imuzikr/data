import type { Point, Rect } from './noteLayout'

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'across' | 'down'
/** face는 눈으로 맞춰 볼 높이다. 위젯은 이름표를 뺀 그림만 맞춘다. */
export interface Item extends Rect { id: string; face?: number }

const GAP = 24
/**
 * 고른 것들을 한 줄로 맞춘 자리. 맞춘 뒤에 서로 겹치면 줄을 따라 벌려 놓는다.
 * across와 down은 맨 앞과 맨 뒤를 그대로 두고 사이의 간격을 고르게 한다.
 */
export function align(items: Item[], how: Align): Map<string, Point> {
  const level = how === 'left' || how === 'center' || how === 'right' || how === 'across'
  // u는 맞추는 방향, v는 줄을 따라가는 방향이다.
  const l = items.map(i => { const f = how === 'down' ? i.h : i.face ?? i.h; return { id: i.id, u: level ? i.x : i.y, a: level ? i.w : f, v: level ? i.y : i.x, b: level ? i.h : i.w } })
  const lo = Math.min(...l.map(i => i.u)), hi = Math.max(...l.map(i => i.u + i.a))
  if (how === 'across' || how === 'down') {
    l.sort((p, q) => p.u + p.a / 2 - q.u - q.a / 2)
    const first = l[0], last = l[l.length - 1], room = last.u - first.u - first.a - l.slice(1, -1).reduce((s, i) => s + i.a, 0)
    const gap = Math.max(GAP, room / (l.length - 1))
    let at = first.u
    for (const i of l) { i.u = at; at += i.a + gap }
  } else {
    const end = how === 'left' || how === 'top' ? 0 : how === 'center' || how === 'middle' ? 0.5 : 1
    for (const i of l) i.u = lo + (hi - lo - i.a) * end
    l.sort((p, q) => p.v + p.b / 2 - q.v - q.b / 2)
    for (let n = 1; n < l.length; n++) { const p = l[n - 1]; if (l[n].v < p.v + p.b + 6) l[n].v = p.v + p.b + GAP }
  }
  return new Map(l.map(i => { const u = Math.round(i.u), v = Math.round(i.v); return [i.id, level ? { x: u, y: v } : { x: v, y: u }] }))
}
