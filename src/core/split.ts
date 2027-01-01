import { groupsOf } from './summary'
import type { Column, Table } from './table'

export const MOST_PANELS = 12
export interface Panels { col: Column; names: string[]; code: Int32Array }
/** 그래프 하나가 놓이는 자리. 눈금 글자는 왼쪽 끝과 맨 아래에만 적는다. */
export interface Panel { k: number; l: number; r: number; t: number; b: number; left: boolean; low: boolean }

/** 나란히 그릴 수 있는 열. "반"처럼 숫자로 적힌 열도 값의 가짓수가 적으면 된다. */
export const panelable = (t: Table) => t.cols.filter(c => { const k = groupsOf(c, t.n).names.length; return k > 1 && k <= MOST_PANELS })
export function panelsOf(t: Table, name?: string): Panels | null {
  const col = name ? t.cols.find(c => c.name === name) : undefined
  if (!col) return null
  const g = groupsOf(col, t.n)
  return g.names.length > 1 && g.names.length <= MOST_PANELS ? { col, names: g.names.map(n => (col.kind === 'num' ? `${col.name} ${n}` : n)), code: g.code } : null
}

/** 그래프 n개를 몇 칸씩 놓을지. 하나하나가 가장 보기 좋은 크기가 되게 하고, 되도록 least보다 낮아지지 않게 한다. */
export function columnsFor(n: number, w: number, h: number, least = 0) {
  let best = 1, most = -Infinity
  for (let c = 1; c <= n; c++) { const row = h / Math.ceil(n / c), s = Math.min(w / c / 1.25, row) - (row < least ? 1e4 : 0); if (s > most + 1e-9) { most = s; best = c } }
  return best
}
const HEAD = 24, GAP = 14
export function layout(n: number, w: number, h: number, pad: { l: number; r: number; t: number; b: number }): Panel[] {
  const c = columnsFor(n, w - pad.l - pad.r, h - pad.b), rows = Math.ceil(n / c)
  const cw = (w - pad.l - pad.r - GAP * (c - 1)) / c, ch = (h - pad.b - 2) / rows - HEAD
  return Array.from({ length: n }, (_, k) => {
    const l = pad.l + (k % c) * (cw + GAP), t = HEAD + 2 + Math.floor(k / c) * (ch + HEAD)
    return { k, l, r: l + cw, t, b: t + ch, left: k % c === 0, low: k + c >= n }
  })
}
