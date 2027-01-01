import { describe, expect, it } from 'vitest'
import { dotTable, DOTS, near, readDots, SHAPES } from '../src/core/paint'
import { fill, headed, oddCells, readPaste, readSheet, SHEET_COLS, SHEET_ROWS, sheetTable } from '../src/core/sheet'
import { cell } from '../src/core/table'
import { rng } from '../src/core/stats'

const S = (cols: object[], rows: string[][]) => readSheet({ cols, rows })
describe('데이터 직접 입력', () => {
  it('적은 값에서 종류를 알아내고, 빈 줄은 빼되 줄 번호는 지킨다', () => {
    const t = sheetTable('반', S([{ name: '이름' }, { name: '키' }, { name: '성별', target: true }], [['민준', '162', '남'], ['', '', ''], ['서연', '', '여'], ['도윤', '1,071', '남'], ['하은', '150.5', '여']]))!
    expect(t.cols.map(c => [c.kind, c.role])).toEqual([['text', 'meta'], ['num', 'feature'], ['cat', 'target']])
    expect(Array.from(t.ids)).toEqual([0, 2, 3, 4])
    expect(Array.from(t.cols[1].num)).toEqual([162, NaN, 1071, 150.5])
    expect(cell(t.cols[2], 1)).toBe('여')
    expect(sheetTable('빈', S([{ name: 'a' }], [[' '], ['']]))).toBeNull()
  })
  it('망가진 설정도 네모반듯한 표로 읽는다', () => {
    expect(readSheet({})).toEqual({ cols: [{ name: '열 1' }], rows: [] })
    const s = readSheet({ cols: [{ name: 'a' }, { name: 'a', kind: 'zzz' }, null], rows: [['1'], 7, ['1', 2, '3', '4']] })
    expect(s.cols.map(c => c.name)).toEqual(['a', 'a (1)', '열 3'])
    expect(s.cols[1].kind).toBeUndefined()
    expect(s.rows).toEqual([['1', '', ''], ['', '', ''], ['1', '', '3']])
  })
  it('엑셀에서 복사한 칸을 제자리에 넣고, 모자란 줄과 열은 늘린다', () => {
    expect(readPaste('민준')).toBeNull()
    expect(readPaste('3,000\n4,000\n')).toEqual([['3,000'], ['4,000']])
    expect(readPaste('"가\n나"\t"말한 ""것"""\r\n1\t\r\n')).toEqual([['가 나', '말한 "것"'], ['1', '']])
    const a = fill(S([{ name: '이름' }, { name: '키' }], [['민준', '160']]), [['161', '남'], ['170', '여']], 0, 1)
    expect(a.cut).toBe(false)
    expect(a.sheet.cols.map(c => c.name)).toEqual(['이름', '키', '열 3'])
    expect(a.sheet.rows).toEqual([['민준', '161', '남'], ['', '170', '여']])
    const b = fill({ cols: [], rows: [] }, [['이름', '키'], ['민준', '160']], -1, 0)
    expect(b.sheet).toEqual({ cols: [{ name: '이름' }, { name: '키' }], rows: [['민준', '160']] })
    expect(headed([['이름', '키'], ['민준', '160']])).toBe(true)
    expect(headed([['민준', '160'], ['서연', '150']])).toBe(false)
    const c = fill(S([{ name: 'a' }], []), Array.from({ length: SHEET_ROWS + 5 }, () => Array(SHEET_COLS + 2).fill('1')), 0, 0)
    expect([c.cut, c.sheet.rows.length, c.sheet.cols.length]).toEqual([true, SHEET_ROWS, SHEET_COLS])
  })
  it('숫자 열에 섞인 오타를 찾는다', () => {
    const s = S([{ name: 'a' }, { name: 'b' }, { name: 'c', kind: 'cat' }], [['1', '가', '1'], ['2', '나', '2'], ['3o', '3', 'x'], ['', '다', '']])
    expect(oddCells(s, 0)).toEqual([2])
    expect(oddCells(s, 1)).toEqual([]); expect(oddCells(s, 2)).toEqual([])
  })
})
describe('점 찍어 데이터 만들기', () => {
  it('쓴 무리만 목표의 범주가 된다', () => {
    const t = dotTable('점', [[1, 2, 3], [3, 4, 1], [5, 6, 3]], true)!
    expect(t.cols[2].cats).toEqual(['나', '라'])
    expect(Array.from(t.cols[2].num)).toEqual([1, 0, 1])
    expect(t.cols[2].role).toBe('target')
    expect(dotTable('점', [[1, 2, 0]], false)!.cols.map(c => c.name)).toEqual(['x', 'y'])
    expect(dotTable('점', [], true)).toBeNull()
  })
  it('좌표는 0에서 100 사이에 있고, 이상한 점은 버린다', () => {
    const q = rng(1)
    for (let i = 0; i < 500; i++) { const [x, y] = near(2, 98, 30, 0, q); expect(x >= 0 && x <= 100 && y >= 0 && y <= 100).toBe(true) }
    expect(readDots([[1, 2, 0], [NaN, 1, 0], [1, 1, 9], 'x', [500, -3, 1]])).toEqual([[1, 2, 0], [100, 0, 1]])
    expect(readDots(Array.from({ length: DOTS + 9 }, () => [1, 1, 0])).length).toBe(DOTS)
    for (const [, make] of SHAPES) { const a = make(); expect(readDots(a)).toEqual(a); expect(make()).toEqual(a) }
  })
})
