/** 캔버스에 적는 메모, 색 영역, 숫자 스탬프, 화살표. 계산에는 쓰이지 않는다. */
export type NoteKind = 'title' | 'memo' | 'question' | 'area' | 'stamp' | 'arrow'
export type NoteColor = 'yellow' | 'pink' | 'blue' | 'green' | 'purple' | 'gray'
export type Size = 'sm' | 'md' | 'lg'
export type List = 'plain' | 'bullet' | 'number' | 'check'
/** 화살촉이 상자의 어느 모서리에 있는지. 꼬리는 맞은편에 있다. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br'
export interface Note {
  id: string; kind: NoteKind; x: number; y: number; w: number; h: number; color: NoteColor; text: string
  /** 질문에 적은 답 */ answer?: string
  /** 질문의 힌트. 없으면 단추도 보이지 않는다. */ hint?: string
  size?: Size; bold?: boolean
  /** 한 줄이 한 항목이다. */ list?: List
  /** 체크한 줄의 번호 */ checked?: number[]
  /** 붙어 있는 위젯. 위젯을 옮기면 따라간다. */ anchorId?: string
  /** 영역에 묶인 위젯과 메모. 붙은 메모는 위젯을 따라가므로 넣지 않는다. 없으면 옛 파일의 배경 영역이다. */ memberIds?: string[]
  /** 영역은 이름표만, 설명과 질문은 작은 아이콘만 남긴다. */ collapsed?: boolean; head?: Corner
}

interface Spec { name: string; hint: string; color: NoteColor; size: [number, number]; min: [number, number] }
export const NOTE: Record<NoteKind, Spec> = {
  title: { name: '제목', hint: '큰 글씨', color: 'gray', size: [340, 44], min: [120, 40] },
  memo: { name: '설명', hint: '색 메모지', color: 'yellow', size: [250, 132], min: [130, 76] },
  question: { name: '질문', hint: '질문과 답 칸', color: 'blue', size: [270, 168], min: [170, 140] },
  area: { name: '영역', hint: '묶어서 색칠하기', color: 'green', size: [420, 260], min: [140, 100] },
  stamp: { name: '숫자', hint: '차례로 찍기', color: 'pink', size: [44, 44], min: [20, 20] },
  arrow: { name: '화살표', hint: '끌어서 그리기', color: 'pink', size: [128, 128], min: [28, 28] },
}
/** 메모 단추에서 고르는 것. 할 일은 줄마다 체크 칸이 있는 설명이다. */
export type Pick = 'title' | 'memo' | 'task' | 'question' | 'area'
export const PICKS: Record<Pick, { name: string; hint: string; color: NoteColor; kind: NoteKind }> = {
  title: { ...NOTE.title, kind: 'title' }, memo: { ...NOTE.memo, kind: 'memo' },
  task: { name: '할 일', hint: '줄마다 체크 칸', color: 'purple', kind: 'memo' },
  question: { ...NOTE.question, kind: 'question' }, area: { ...NOTE.area, kind: 'area' },
}
export const NOTE_KINDS = Object.keys(NOTE) as NoteKind[]
export const NOTE_COLORS: Record<NoteColor, string> = { yellow: '노랑', pink: '분홍', blue: '파랑', green: '초록', purple: '보라', gray: '회색' }
/** 숫자와 화살표는 같은 색을 진하게 쓴다. */
export const MARK_COLORS: Record<NoteColor, string> = { yellow: '주황', pink: '빨강', blue: '파랑', green: '초록', purple: '보라', gray: '검정' }
/** 바깥을 누르면 저절로 아이콘이 되는 메모. 할 일과 질문은 위젯을 쓰면서 계속 봐야 하므로 펼쳐 둔다. */
export const tucks = (n: Note) => n.kind === 'memo' && n.list !== 'check' && !n.collapsed && !!n.text.trim()
export const canFold = (k: NoteKind) => k === 'area' || k === 'memo' || k === 'question'
export const isMark = (k: NoteKind) => k === 'stamp' || k === 'arrow'
export const SIZES: Record<Size, string> = { sm: '작게', md: '보통', lg: '크게' }
export const LISTS: Record<Exclude<List, 'plain'>, string> = { bullet: '글머리 기호', number: '숫자 목록', check: '체크박스' }
/** 숫자 스탬프의 지름. 단추로는 이 단계로, 모서리를 끌면 MIN과 MAX 사이에서 자유롭게 바꾼다. */
export const STAMP = [24, 32, 44, 60, 80, 110], STAMP_MIN = 20, STAMP_MAX = 200
export const stampStep = (w: number, by: 1 | -1) => (by > 0 ? STAMP.find(s => s > w + 1) : STAMP.findLast(s => s < w - 1))

/** 새로 쓸 수 있는 글자 수와 메모 수 */
export const MAX_TEXT = 5000, MAX_NOTES = 500
/** 읽을 때는 넉넉히 받는다. 예전에 길게 쓴 글이 다시 열 때 말없이 잘리지 않게 한다. */
const READ_TEXT = 100_000, READ_NOTES = 2000, MAX_SIDE = 5000

const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, READ_TEXT) : '')
export const lines = (text: string) => text.split('\n')

/** 파일에서 읽은 메모를 확인한다. 메모가 생기기 전의 파일에는 아무것도 없다. nodes는 파일에 있는 위젯의 id다. */
export function readNotes(raw: unknown, nodes: Iterable<string> = []): Note[] {
  if (!Array.isArray(raw)) return []
  const beads = new Set(nodes), ids = new Set(beads)
  const out: Note[] = []
  for (const n of raw.slice(0, READ_NOTES)) {
    if (typeof n?.id !== 'string' || ids.has(n.id) || !Object.hasOwn(NOTE, n.kind) || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue
    const kind = n.kind as NoteKind, spec = NOTE[kind]
    const side = (v: unknown, i: 0 | 1) => (Number.isFinite(v) ? Math.min(MAX_SIDE, Math.max(spec.min[i], v as number)) : spec.size[i])
    ids.add(n.id)
    const m: Note = { id: n.id, kind, x: n.x, y: n.y, w: side(n.w, 0), h: side(n.h, 1), color: Object.hasOwn(NOTE_COLORS, n.color) ? n.color : spec.color, text: str(n.text) }
    if (kind === 'question') { m.answer = str(n.answer); if (str(n.hint)) m.hint = str(n.hint) }
    if (Object.hasOwn(SIZES, n.size)) m.size = n.size
    if (kind === 'memo') {
      if (n.bold === true) m.bold = true
      if (Object.hasOwn(LISTS, n.list)) m.list = n.list
      const count = lines(m.text).length
      if (Array.isArray(n.checked)) m.checked = [...new Set<number>(n.checked)].filter(i => Number.isInteger(i) && i >= 0 && i < count)
    }
    if (kind === 'stamp') m.w = m.h = Math.min(STAMP_MAX, m.w)
    if (kind === 'arrow') m.head = ['tl', 'tr', 'bl', 'br'].includes(n.head) ? n.head : 'br'
    if (n.collapsed === true && canFold(kind)) m.collapsed = true
    if (kind === 'area') { if (Array.isArray(n.memberIds)) m.memberIds = n.memberIds }
    else if (kind !== 'arrow' && beads.has(n.anchorId)) m.anchorId = n.anchorId
    out.push(m)
  }
  // 없는 것, 다른 영역, 붙은 메모, 이미 다른 영역에 든 것은 묶음에서 뺀다.
  const free = new Set([...beads, ...out.filter(n => n.kind !== 'area' && !n.anchorId).map(n => n.id)])
  for (const m of out) if (m.memberIds) m.memberIds = m.memberIds.filter(i => free.delete(i))
  return out
}

/** 글을 고쳤을 때 체크가 원래 문장을 따라가게 한다. */
export function recheck(old: string, next: string, checked: number[]): number[] {
  const a = lines(old), b = lines(next)
  let head = 0, tail = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const from = Array.from({ length: a.length - head - tail }, (_, i) => head + i), to = Array.from({ length: b.length - head - tail }, (_, i) => head + i)
  const map = new Map<number, number>()
  for (let i = 0; i < a.length; i++) if (i < head) map.set(i, i); else if (i >= a.length - tail) map.set(i, i + b.length - a.length)
  for (const i of from) { const k = to.findIndex(j => a[i] && b[j] === a[i]); if (k >= 0) { map.set(i, to[k]); to.splice(k, 1) } }
  // 한 줄을 고치는 중이면 그 줄의 체크를 그대로 둔다.
  const rest = from.filter(i => !map.has(i))
  if (rest.length === to.length || to.length === 1 || rest.length === 1) rest.forEach((i, k) => to[k] !== undefined && map.set(i, to[k]))
  return [...new Set(checked.flatMap(i => map.get(i) ?? []))].filter(i => b[i].trim()).sort((p, q) => p - q)
}
/** 체크할 수 있는 줄과 그중 체크한 줄의 수 */
export const progress = (n: Note) => { const l = lines(n.text); return { all: l.filter(s => s.trim()).length, done: (n.checked ?? []).filter(i => l[i]?.trim()).length } }

/** 나눠 줄 사본에서 답과 체크를 비운다. */
export const blankNotes = (notes: Note[]): Note[] => notes.map(({ checked, ...n }) => ({ ...n, ...(n.answer !== undefined ? { answer: '' } : {}) }))
export const replies = (notes: Note[]) => ({ questions: notes.filter(n => n.kind === 'question').length, answers: notes.filter(n => n.answer?.trim()).length, checks: notes.reduce((s, n) => s + (n.list === 'check' ? progress(n).done : 0), 0) })
