import { buildTable, isNumber, takeRows, type Kind, type Table } from './table'
import { uniqueName } from './names'

/** 직접 적은 표. 칸의 글자를 그대로 두고, 숫자인지 범주인지는 계산할 때 알아낸다. */
export interface SheetCol { name: string; kind?: Kind; target?: boolean }
export interface Sheet { cols: SheetCol[]; rows: string[][] }
export const SHEET_ROWS = 1000, SHEET_COLS = 30

const KINDS = ['num', 'cat', 'text']
/** 손으로 고친 작업 파일이 들어와도 네모반듯한 표로 만든다. */
export function readSheet(s: { cols?: unknown; rows?: unknown }): Sheet {
  const taken = new Set<string>()
  const cols = (Array.isArray(s.cols) ? s.cols : []).slice(0, SHEET_COLS).map((c, i): SheetCol => {
    const name = uniqueName(typeof c?.name === 'string' && c.name.trim() ? c.name.trim() : `열 ${i + 1}`, taken)
    taken.add(name)
    return { name, ...(KINDS.includes(c?.kind) ? { kind: c.kind } : {}), ...(c?.target === true ? { target: true } : {}) }
  })
  if (!cols.length) cols.push({ name: '열 1' })
  const rows = (Array.isArray(s.rows) ? s.rows : []).slice(0, SHEET_ROWS).map(r => cols.map((_, j) => (Array.isArray(r) && typeof r[j] === 'string' ? r[j] : '')))
  return { cols, rows }
}
const blank = (r: string[]) => r.every(v => !v.trim())
/** 비어 있는 줄은 건너뛴다. 행 번호는 적은 줄의 번호 그대로다. 적은 것이 없으면 null */
export function sheetTable(name: string, { cols, rows }: Sheet): Table | null {
  const used = rows.flatMap((r, i) => (blank(r) ? [] : [i]))
  if (!used.length) return null
  const over = Object.fromEntries(cols.map(c => [c.name, { kind: c.kind, role: c.target ? 'target' as const : undefined }]))
  return takeRows(buildTable(name, [cols.map(c => c.name), ...rows], over), used)
}

/** 엑셀이나 구글 시트에서 복사한 칸들. 칸 하나뿐이면 null */
export function readPaste(text: string): string[][] | null {
  const t = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  if (!/[\t\n]/.test(t)) return null
  const rows: string[][] = [[]]
  let cur = '', quoted = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (quoted) { if (ch !== '"') cur += ch; else if (t[i + 1] === '"') { cur += '"'; i++ } else quoted = false }
    else if (ch === '"' && !cur) quoted = true
    else if (ch === '\t' || ch === '\n') { rows[rows.length - 1].push(cur); cur = ''; if (ch === '\n') rows.push([]) }
    else cur += ch
  }
  rows[rows.length - 1].push(cur)
  return rows.map(r => r.map(v => v.replace(/\s*\n\s*/g, ' ').trim()))
}
/** 첫 줄이 열 이름인지. 첫 줄에는 숫자가 없고 아래에는 있을 때만 그렇게 본다. */
export const headed = (p: string[][]) => p.length > 1 && p[0].every(v => v !== '' && !isNumber(v)) && new Set(p[0]).size === p[0].length && p.slice(1).some(r => r.some(isNumber))

/** 붙여 넣은 칸들을 (r, c)부터 채운다. r이 -1이면 첫 줄은 열 이름이 된다. 넘치는 것은 버리고 cut으로 알린다. */
export function fill(s: Sheet, p: string[][], r: number, c: number): { sheet: Sheet; cut: boolean } {
  const wide = Math.max(...p.map(x => x.length)), head = r < 0
  const W = Math.min(SHEET_COLS, Math.max(s.cols.length, c + wide)), from = head ? 0 : r, body = head ? p.slice(1) : p
  const H = Math.min(SHEET_ROWS, Math.max(s.rows.length, from + body.length))
  const cols = Array.from({ length: W }, (_, j) => ({ ...(s.cols[j] ?? { name: '' }), ...(head && p[0][j - c] ? { name: p[0][j - c] } : {}) }))
  const rows = Array.from({ length: H }, (_, i) => Array.from({ length: W }, (_, j) => body[i - from]?.[j - c] ?? s.rows[i]?.[j] ?? ''))
  return { sheet: readSheet({ cols, rows }), cut: c + wide > SHEET_COLS || from + body.length > SHEET_ROWS }
}

/** 대부분 숫자인데 몇 칸만 숫자가 아닐 때, 그 칸이 있는 줄. 오타를 찾는 데 쓴다. */
export function oddCells(s: Sheet, c: number): number[] {
  if (s.cols[c].kind && s.cols[c].kind !== 'num') return []
  const filled = s.rows.flatMap((r, i) => (r[c].trim() ? [i] : [])), odd = filled.filter(i => !isNumber(s.rows[i][c]))
  return odd.length && (s.cols[c].kind === 'num' || (filled.length - odd.length) / filled.length >= 0.6) ? odd : []
}
