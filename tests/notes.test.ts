import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { NOTE, NOTE_KINDS, blankNotes, readNotes, recheck, type Note } from '../src/core/notes'
import { analysisChanged, anchor, areaOf, arrowPath, carried, ends, folding, inside, join, mend, spanned, tie, twinNote } from '../src/core/noteLayout'

describe('작업 파일의 메모', () => {
  it('메모가 없던 때의 파일은 빈 목록으로 읽는다', () => {
    const old = JSON.parse(readFileSync(new URL('./review.dstudio', import.meta.url), 'utf8'))
    expect(old.notes).toBeUndefined()
    expect(readNotes(old.notes)).toEqual([])
  })
  it('저장한 메모는 그대로 돌아온다', () => {
    const notes = NOTE_KINDS.map((kind, i) => ({ id: `n${i}`, kind, x: i * 10, y: -5, ...(kind === 'stamp' ? { w: 90, h: 90 } : { w: 300, h: 200 }), color: 'pink' as const, text: '한글\n두 줄', ...(kind === 'question' ? { answer: '답', hint: '힌트' } : kind === 'arrow' ? { head: 'tl' as const, size: 'lg' as const } : kind === 'memo' ? { bold: true, collapsed: true, list: 'check' as const, checked: [1] } : {}) }))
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

const note = (id: string, o: Partial<Note> = {}): Note => ({ id, kind: 'memo', x: 0, y: 0, w: 200, h: 90, color: 'blue', text: '', ...o })
const edge = (id: string, from: string, to: string) => ({ id, from, to, out: 'data', in: 'data' })

describe('메모끼리의 관계', () => {
  it('길게 쓴 글을 말없이 자르지 않고, 없는 것을 가리키면 떼어 낸다', () => {
    const read = readNotes([note('a', { text: '가'.repeat(7000), anchorId: 'gone' }), note('b', { anchorId: 'w' }), note('z', { kind: 'area', memberIds: ['w', 'w', 'a', 'b', 'z', 'none', 'y'] as string[] }), note('y', { kind: 'area', memberIds: ['w', 'a'] }), note('old', { kind: 'area' })], ['w'])
    expect(read[0].text.length).toBe(7000)
    expect(read[0].anchorId).toBeUndefined()
    expect(read.map(n => n.memberIds)).toEqual([undefined, undefined, ['w', 'a'], [], undefined])
  })
  it('영역을 옮기면 위젯과 붙은 메모가 한 번씩 따라간다', () => {
    const notes = [note('z', { kind: 'area', memberIds: ['w', 'm'] }), note('p', { anchorId: 'w' }), note('m'), note('q')]
    expect([...carried(['z', 'w'], ['z'], notes)].sort()).toEqual(['m', 'p', 'w', 'z'])
    expect([...carried(['z'], [], notes)]).toEqual(['z'])
    expect([...carried(['w'], [], notes)]).toEqual(['w', 'p'])
  })
  it('위젯을 지우면 메모는 떨어져 나와 영역에 남는다', () => {
    const notes = [note('z', { kind: 'area', memberIds: ['w', 'v'] }), note('p', { anchorId: 'w' })]
    const next = mend(notes, new Set(['v']))
    expect(next[0].memberIds).toEqual(['v', 'p'])
    expect('anchorId' in next[1]).toBe(false)
    expect(mend(notes, new Set(['v', 'w']))).toBe(notes)
  })
  it('붙이면 묶음에서 빠지고 떼면 위젯이 있던 영역에 든다. 한 항목은 한 영역에만 든다', () => {
    let notes = [note('z', { kind: 'area', memberIds: ['w', 'p'] }), note('y', { kind: 'area', memberIds: [] }), note('p')]
    notes = anchor(notes, 'p', 'w')
    expect(notes[0].memberIds).toEqual(['w'])
    expect(inside(notes[0], notes)).toEqual(['w', 'p'])
    notes = join(notes, 'y', ['w', 'p'])
    expect(notes.slice(0, 2).map(n => n.memberIds)).toEqual([[], ['w']])
    notes = anchor(notes, 'p', null)
    expect(areaOf('p', notes)?.id).toBe('y')
  })
  it('복제한 메모는 답이 비고, 함께 복제한 위젯에 붙는다', () => {
    const q = note('q', { kind: 'question', answer: '답', anchorId: 'w' })
    expect(twinNote(q, new Map([['q', 'q2']]))).toMatchObject({ id: 'q2', answer: '', anchorId: 'w' })
    expect(twinNote(q, new Map([['q', 'q2'], ['w', 'w2']]))).toMatchObject({ anchorId: 'w2' })
    expect(twinNote(note('z', { kind: 'area', memberIds: ['w', 'q'] }), new Map([['z', 'z2']])).memberIds).toEqual([])
  })
  it('접은 영역은 안쪽 선을 감추고 경계를 넘는 선만 남긴다', () => {
    const notes = [note('z', { kind: 'area', memberIds: ['b', 'c'], collapsed: true }), note('p', { anchorId: 'c' })]
    const f = folding(notes, [edge('1', 'a', 'b'), edge('2', 'b', 'c'), edge('3', 'c', 'd'), edge('4', 'b', 'd'), edge('5', 'a', 'd')])
    expect([...f.into.keys()]).toEqual(['b', 'c', 'p'])
    expect(f.plain.map(e => e.id)).toEqual(['5'])
    expect(f.through.map(t => [t.from, t.to])).toEqual([['a', 'z'], ['z', 'd']])
    expect(f.count.get('z')).toEqual({ in: 1, out: 2 })
  })
  it('자리만 바뀌면 다시 계산하지 않는다', () => {
    const settings = {}, g = { nodes: [{ id: 'a', type: 'file', x: 0, y: 0, settings }], edges: [edge('1', 'a', 'b')] }
    expect(analysisChanged(g, { nodes: [{ ...g.nodes[0], x: 9 }], edges: [...g.edges] })).toBe(false)
    expect(analysisChanged(g, { ...g, nodes: [{ ...g.nodes[0], settings: {} }] })).toBe(true)
    expect(analysisChanged(g, { ...g, nodes: [{ ...g.nodes[0], title: '새 이름' }] })).toBe(true)
    expect(analysisChanged(g, { ...g, edges: [{ ...g.edges[0], out: 'rest' }] })).toBe(true)
  })
})
describe('체크와 화살표', () => {
  it('글을 고쳐도 체크가 문장을 따라간다', () => {
    expect(recheck('가\n나\n다', '새 줄\n가\n나\n다', [1])).toEqual([2])
    expect(recheck('가\n나\n다', '가\n나는\n다', [1, 2])).toEqual([1, 2])
    expect(recheck('가\n나\n다', '다\n가\n나', [2])).toEqual([0])
    expect(recheck('가\n나\n다', '가\n다', [1])).toEqual([])
    expect(recheck('가\n나', '가\n나\n', [1])).toEqual([1])
  })
  it('수업용 사본은 답과 체크만 비운다', () => {
    const mine = [note('q', { kind: 'question', text: '왜?', answer: '비밀', hint: '힌트' }), note('t', { list: 'check', text: '가', checked: [0] })]
    expect(JSON.stringify(blankNotes(mine))).not.toMatch(/비밀|checked/)
    expect(blankNotes(mine)[0]).toMatchObject({ text: '왜?', hint: '힌트', answer: '' })
    expect(mine[0].answer).toBe('비밀')
  })
  it('화살표는 어느 쪽으로 그려도 두 끝이 그대로다', () => {
    for (const [a, b] of [[[0, 0], [90, 40]], [[90, 0], [0, 40]], [[10, 80], [90, 80]], [[50, 90], [50, 0]]].map(l => l.map(([x, y]) => ({ x, y })))) {
      const s = spanned(a, b)
      expect(ends(s)).toEqual({ tail: a, head: b })
      expect(arrowPath(a, b)).not.toMatch(/NaN/)
    }
  })
  it('메모와 위젯을 잇는 선은 데이터가 드나드는 양옆을 피한다', () => {
    const bead = { x: 300, y: 300, w: 100, h: 100 }, at = (x: number, y: number) => { const t = tie({ x, y, w: 60, h: 40 }, bead); return [t.from, t.to] }
    expect(at(0, 330)).toEqual(['right', 'top'])
    expect(at(600, 100)).toEqual(['left', 'top'])
    expect(at(320, 100)).toEqual(['bottom', 'top'])
    expect(at(320, 600)).toEqual(['top', 'bottom'])
  })
})
