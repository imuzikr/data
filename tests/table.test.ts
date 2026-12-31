import { describe, expect, it } from 'vitest'
import { buildTable, decodeText, parseDelimited, toCSV } from '../src/core/table'

describe('파일 읽기', () => {
  it('따옴표, 쉼표, 줄바꿈, 빈 줄', () => {
    expect(parseDelimited('\ufeffa,b\r\n"x, ""y""","1\n2"\r\n\r\n3,\r\n')).toEqual([['a', 'b'], ['x, "y"', '1\n2'], ['3', '']])
  })
  it('탭과 세미콜론 구분', () => {
    expect(parseDelimited('a\tb\n1\t2')[1]).toEqual(['1', '2'])
    expect(parseDelimited('a;b\n1,5;2')[1]).toEqual(['1,5', '2'])
  })
  it('EUC-KR 파일', () => expect(decodeText(Uint8Array.from([0xb0, 0xa1, 0xb3, 0xaa]).buffer)).toBe('가나'))
  it('열 종류를 알아내고 결측을 구분한다', () => {
    const t = buildTable('t', parseDelimited('수,반,이름,수\n"1,200",가,김,1\n?,나,이,2\n3,가,박,3\n4,나,최,4'))
    expect(t.cols.map(c => [c.name, c.kind])).toEqual([['수', 'num'], ['반', 'cat'], ['이름', 'text'], ['수 (2)', 'num']])
    expect(t.cols[0].num[0]).toBe(1200)
    expect(t.cols[0].num[1]).toBeNaN()
  })
  it('저장한 뒤 다시 읽으면 같고, 수식은 막는다', () => {
    const t = buildTable('t', parseDelimited('a,b\n1,"x,y"\n-2,=1+1\n,z'))
    const csv = toCSV(t)
    expect(csv).toContain("'=1+1")
    expect(csv).toContain('-2,')
    expect(parseDelimited(csv)).toHaveLength(4)
  })
})
