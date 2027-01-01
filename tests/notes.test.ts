import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NOTE, NOTE_KINDS, readNotes } from '../src/core/notes'

describe('작업 파일의 메모', () => {
  it('메모가 없던 때의 파일은 빈 목록으로 읽는다', () => {
    const old = JSON.parse(readFileSync(new URL('./review.dstudio', import.meta.url), 'utf8'))
    expect(old.notes).toBeUndefined()
    expect(readNotes(old.notes)).toEqual([])
  })
  it('저장한 메모는 그대로 돌아온다', () => {
    const notes = NOTE_KINDS.map((kind, i) => ({ id: `n${i}`, kind, x: i * 10, y: -5, w: 300, h: 200, color: 'pink' as const, text: '한글\n두 줄', ...(kind === 'question' ? { answer: '답' } : {}) }))
    expect(readNotes(JSON.parse(JSON.stringify(notes)))).toEqual(notes)
  })
  it('망가진 메모는 버리거나 고쳐서 화면을 멈추지 않는다', () => {
    const ok = { id: 'a', kind: 'memo', x: 0, y: 0, w: 200, h: 90, color: 'blue', text: '' }
    const read = readNotes([ok, null, 3, { ...ok }, { ...ok, id: 'node' }, { ...ok, id: 'b', kind: 'toString' }, { ...ok, id: 'c', x: 'NaN' }, { ...ok, id: 'd', w: -5, h: 1e9, color: 'constructor', text: 7 }], ['node'])
    expect(read.map(n => n.id)).toEqual(['a', 'd'])
    expect(read[1]).toMatchObject({ w: NOTE.memo.min[0], h: 5000, color: 'yellow', text: '' })
    for (const bad of [null, {}, 'x', 1]) expect(readNotes(bad)).toEqual([])
  })
})
