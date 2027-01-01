/** 모든 위젯이 주고받는 표. 열 단위로 저장하고, 바뀌지 않은 열은 복사하지 않고 공유한다. */
export type Kind = 'num' | 'cat' | 'text'
export type Role = 'feature' | 'target' | 'meta'

export interface Column {
  name: string
  kind: Kind
  role: Role
  /** num: 값, cat: cats의 번호. 결측은 NaN. text 열에서는 비어 있다. */
  num: Float64Array
  cats: string[]
  /** text 열의 값. 다른 열에서는 비어 있다. */
  text: string[]
}

export interface Table {
  name: string
  n: number
  cols: Column[]
  /** 원본 행 번호. 행을 거르거나 섞어도 유지되어 위젯끼리 같은 행을 가리킬 수 있다. */
  ids: Int32Array
  /** 행 번호를 처음 매긴 곳. 이것이 같은 표끼리만 같은 번호가 같은 행을 뜻한다. */
  root?: string
}

export const numCol = (name: string, values: ArrayLike<number>, role: Role = 'feature'): Column => ({
  name, kind: 'num', role, num: Float64Array.from(values), cats: [], text: [],
})
export const catCol = (name: string, codes: ArrayLike<number>, cats: string[], role: Role = 'feature'): Column => ({
  name, kind: 'cat', role, num: Float64Array.from(codes), cats, text: [],
})

export const features = (t: Table) => t.cols.filter(c => c.role === 'feature' && c.kind !== 'text')
export const target = (t: Table) => t.cols.find(c => c.role === 'target' && c.kind !== 'text')

export function takeRows(t: Table, rows: ArrayLike<number>): Table {
  const n = rows.length
  const ids = new Int32Array(n)
  for (let i = 0; i < n; i++) ids[i] = t.ids[rows[i]]
  const cols = t.cols.map(c => {
    if (c.kind === 'text') return { ...c, text: Array.from({ length: n }, (_, i) => c.text[rows[i]]) }
    const num = new Float64Array(n)
    for (let i = 0; i < n; i++) num[i] = c.num[rows[i]]
    return { ...c, num }
  })
  return { ...t, n, ids, cols }
}

export function rowsById(t: Table, ids: number[]): number[] {
  const want = new Set(ids)
  const out: number[] = []
  for (let i = 0; i < t.n; i++) if (want.has(t.ids[i])) out.push(i)
  return out
}

/** 유효 숫자를 줄여 사람이 읽기 좋은 수로 바꾼다. */
export function fmt(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return '?'
  if (Number.isInteger(v)) return String(v)
  const a = Math.abs(v)
  if (a >= 1000) return v.toFixed(1)
  if (a !== 0 && a < 0.0001) return v.toExponential(2)
  return String(+v.toPrecision(digits))
}

export function cell(c: Column, i: number): string {
  if (c.kind === 'text') return c.text[i] ?? ''
  const v = c.num[i]
  if (Number.isNaN(v)) return ''
  return c.kind === 'cat' ? c.cats[v] : String(+v.toPrecision(12))
}

/** 받침에 맞는 조사를 붙인다. josa('데이터', '을', '를') → '데이터를' */
export function josa(word: string, closed: string, open: string) {
  const c = word.charCodeAt(word.length - 1) - 0xac00
  return word + (c >= 0 && c < 11172 && c % 28 ? closed : open)
}

const MISSING = new Set(['', '?', 'na', 'n/a', 'nan', 'null', 'none', '.', '~', '-'])
const isMissing = (s: string) => MISSING.has(s.trim().toLowerCase())
const NUMBER = /^[-+]?(\d+(\.\d*)?|\.\d+|\d{1,3}(,\d{3})+(\.\d*)?)(e[-+]?\d+)?$/i
const toNumber = (s: string) => {
  const t = s.trim()
  return NUMBER.test(t) ? Number(t.replaceAll(',', '')) : NaN
}

export const isNumber = (s: string) => !Number.isNaN(toNumber(s))

/** 따옴표, 줄바꿈이 든 칸, BOM을 처리하는 CSV 읽기. 구분자는 첫 줄에서 알아낸다. */
export function parseDelimited(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const nl = text.search(/[\r\n]/)
  const first = (nl < 0 ? text : text.slice(0, nl)).replace(/"[^"]*"/g, '')
  const count = (d: string) => first.split(d).length
  const sep = ['\t', ';', ','].reduce((a, b) => (count(b) > count(a) ? b : a), ',')
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch !== '"') cur += ch
      else if (text[i + 1] === '"') { cur += '"'; i++ }
      else quoted = false
    } else if (ch === '"' && cur === '') quoted = true
    else if (ch === sep) { row.push(cur); cur = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cur); cur = ''
      if (row.length > 1 || row[0].trim() !== '') rows.push(row)
      row = []
    } else cur += ch
  }
  if (cur !== '' || row.length) { row.push(cur); if (row.length > 1 || row[0].trim() !== '') rows.push(row) }
  return rows
}

export type Overrides = Record<string, { kind?: Kind; role?: Role | 'skip' }>

export function buildTable(name: string, raw: string[][], over: Overrides = {}): Table {
  if (raw.length < 2) throw new Error('첫 줄에 열 이름이, 그 아래에 데이터가 한 줄 이상 있어야 합니다.')
  const used = new Map<string, number>()
  const header = raw[0].map((h, i) => {
    const base = h.trim() || `열 ${i + 1}`
    const k = used.get(base) ?? 0
    used.set(base, k + 1)
    return k ? `${base} (${k + 1})` : base
  })
  const n = raw.length - 1
  const cols: Column[] = []
  header.forEach((h, j) => {
    const o = over[h] ?? {}
    if (o.role === 'skip') return
    const vals = new Array<string>(n)
    for (let i = 0; i < n; i++) vals[i] = (raw[i + 1][j] ?? '').trim()
    const kind = o.kind ?? inferKind(vals)
    const role: Role = kind === 'text' ? 'meta' : (o.role ?? 'feature')
    if (kind === 'text') cols.push({ name: h, kind, role, num: new Float64Array(0), cats: [], text: vals })
    else if (kind === 'num') cols.push(numCol(h, vals.map(toNumber), role))
    else {
      const cats = [...new Set(vals.filter(v => !isMissing(v)))]
      cats.sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
      const at = new Map(cats.map((c, i) => [c, i]))
      cols.push(catCol(h, vals.map(v => at.get(v) ?? NaN), cats, role))
    }
  })
  // 목표는 하나만 둔다.
  let seen = false
  for (const c of cols) if (c.role === 'target') { if (seen) c.role = 'feature'; seen = true }
  return { name, n, cols, ids: Int32Array.from({ length: n }, (_, i) => i) }
}

function inferKind(vals: string[]): Kind {
  let present = 0
  let numeric = 0
  const uniq = new Set<string>()
  for (const v of vals) {
    if (isMissing(v)) continue
    present++
    if (!Number.isNaN(toNumber(v))) numeric++
    uniq.add(v)
  }
  if (!present) return 'text'
  if (numeric === present) return 'num'
  return uniq.size <= Math.max(2, Math.min(60, present ** 0.7)) && uniq.size < present ? 'cat' : 'text'
}

export function toCSV(t: Table): string {
  // 스프레드시트에서 수식으로 실행될 수 있는 글자는 앞에 '를 붙여 막는다.
  const esc = (s: string, text: boolean) => {
    if (text && /^[=+\-@\t]/.test(s) && Number.isNaN(toNumber(s))) s = `'${s}`
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
  }
  const lines = [t.cols.map(c => esc(c.name, true)).join(',')]
  for (let i = 0; i < t.n; i++) lines.push(t.cols.map(c => esc(cell(c, i), c.kind !== 'num')).join(','))
  return lines.join('\r\n') + '\r\n'
}

/** UTF-8이 아니면 한국 공공 데이터에 흔한 EUC-KR(CP949)로 읽는다. */
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf) } catch { return new TextDecoder('euc-kr').decode(buf) }
}
