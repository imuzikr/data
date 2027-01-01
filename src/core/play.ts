/** 학생이 그래프를 직접 움직여 보는 기능의 계산 */

/** 점들을 겹치지 않게 아래에서 위로 쌓는다. 자리가 모자라면 점을 줄이고, 그래도 모자라면 촘촘히 겹쳐 쌓는다. 점을 옮기는 동안에는 fixed로 크기를 붙들어 둔다. */
export function pack(px: number[], height: number, fixed?: number) {
  const order = px.map((_, i) => i).sort((a, b) => px[a] - px[b] || a - b)
  const stack = (r: number) => {
    const level = new Map<number, number>(), x = new Float64Array(px.length), y = new Float64Array(px.length)
    let top = 0
    for (const i of order) {
      const col = Math.round(px[i] / (2 * r)), k = level.get(col) ?? 0
      level.set(col, k + 1)
      x[i] = col * 2 * r; y[i] = k
      top = Math.max(top, k + 1)
    }
    return { x, y, top }
  }
  for (let r = fixed ?? 8; ; r -= 0.5) {
    const s = stack(r)
    if (s.top * 2 * r > height && r > 2.5 && !fixed) continue
    const step = Math.min(2 * r, (height - 2 * r) / Math.max(1, s.top - 1))
    return { r, x: s.x, y: s.y.map(k => r + k * step) }
  }
}

export interface Aim { a: number; b: number }
/** 직선이 점에서 벗어난 만큼을 제곱해 더한 값 */
export function squares(x: ArrayLike<number>, y: ArrayLike<number>, { a, b }: Aim): number {
  let s = 0
  for (let i = 0; i < x.length; i++) { const d = y[i] - a * x[i] - b; if (!Number.isNaN(d)) s += d * d }
  return s
}
/** 보이는 상자 안에 들어오는 직선의 두 끝. 상자를 지나지 않으면 null */
export function inside({ a, b }: Aim, [x0, x1]: [number, number], [y0, y1]: [number, number]): [number, number] | null {
  if (!a) return b >= y0 && b <= y1 ? [x0, x1] : null
  const p = (y0 - b) / a, q = (y1 - b) / a
  const lo = Math.max(x0, Math.min(p, q)), hi = Math.min(x1, Math.max(p, q))
  return hi > lo ? [lo, hi] : null
}
/** 축의 범위를 되도록 그대로 둔다. 새 범위가 벗어나면 그쪽으로 여유를 두고 넓히고, 많이 작아지면 새로 잡는다. */
export function hold(old: [number, number], now: [number, number]): [number, number] {
  const a = old[1] - old[0], b = now[1] - now[0]
  if (!(a > 0) || !Number.isFinite(a) || b < a * 0.25) return now
  const room = Math.max(a, b) * 0.4
  return [now[0] < old[0] - a * 1e-9 ? now[0] - room : old[0], now[1] > old[1] + a * 1e-9 ? now[1] + room : old[1]]
}
