/** 캔버스에 적는 메모와 색 영역. 계산에는 쓰이지 않는다. */
export type NoteKind = 'title' | 'memo' | 'question' | 'area'
export type NoteColor = 'yellow' | 'pink' | 'blue' | 'green' | 'purple' | 'gray'
export interface Note { id: string; kind: NoteKind; x: number; y: number; w: number; h: number; color: NoteColor; text: string; /** 질문에 적은 답 */ answer?: string }

export const NOTE: Record<NoteKind, { name: string; hint: string; color: NoteColor; size: [number, number]; min: [number, number] }> = {
  title: { name: '제목', hint: '큰 글씨', color: 'gray', size: [340, 44], min: [120, 40] },
  memo: { name: '설명', hint: '색 메모지', color: 'yellow', size: [230, 104], min: [120, 56] },
  question: { name: '질문', hint: '질문과 답 칸', color: 'blue', size: [260, 136], min: [170, 110] },
  area: { name: '영역', hint: '묶어서 색칠하기', color: 'green', size: [420, 260], min: [140, 100] },
}
export const NOTE_KINDS = Object.keys(NOTE) as NoteKind[]
export const NOTE_COLORS: Record<NoteColor, string> = { yellow: '노랑', pink: '분홍', blue: '파랑', green: '초록', purple: '보라', gray: '회색' }

const MAX = 5000
/** 파일에서 읽은 메모를 확인한다. 메모가 생기기 전의 파일에는 아무것도 없다. */
export function readNotes(raw: unknown, taken: Iterable<string> = []): Note[] {
  if (!Array.isArray(raw)) return []
  const ids = new Set(taken)
  const out: Note[] = []
  for (const n of raw.slice(0, 500)) {
    if (typeof n?.id !== 'string' || ids.has(n.id) || !Object.hasOwn(NOTE, n.kind) || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue
    const spec = NOTE[n.kind as NoteKind]
    const side = (v: unknown, i: 0 | 1) => (Number.isFinite(v) ? Math.min(MAX, Math.max(spec.min[i], v as number)) : spec.size[i])
    ids.add(n.id)
    out.push({
      id: n.id, kind: n.kind, x: n.x, y: n.y, w: side(n.w, 0), h: side(n.h, 1),
      color: Object.hasOwn(NOTE_COLORS, n.color) ? n.color : spec.color, text: typeof n.text === 'string' ? n.text.slice(0, MAX) : '',
      ...(n.kind === 'question' ? { answer: typeof n.answer === 'string' ? n.answer.slice(0, MAX) : '' } : {}),
    })
  }
  return out
}
