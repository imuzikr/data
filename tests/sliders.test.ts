import { describe, expect, it } from 'vitest'
import { compute, parseFormula, Unknown } from '../src/core/formula'
import { hold } from '../src/core/play'
import { badName, freeName, newSlider, readSliders, renameIn, roundUp, snap, stepOf } from '../src/core/sliders'
import { columnsFor, layout, panelable, panelsOf } from '../src/core/split'
import { buildTable } from '../src/core/table'

const t = buildTable('반', [['이름', '반', '성별', '키', 'a점수'], ...Array.from({ length: 24 }, (_, i) => [`학생${i}`, String((i % 3) + 1), i % 2 ? '남' : '여', String(150 + i), String(i)])])

describe('슬라이더', () => {
  it('식 속의 이름이 슬라이더의 값이 되고, 값은 계산할 때마다 새로 읽는다', () => {
    expect(compute('[키] * a', 'z', t, { a: 2 }).col.num[1]).toBe(302)
    expect(compute('a점수 + a', 'z', t, { a: 2 }).col.num[3]).toBe(5)
    const v = { x: 3, b: 1 }, f = parseFormula('x ^ 2 + b', t, v)
    expect(f(0)).toBe(10)
    v.x = 4; v.b = 0
    expect(f(0)).toBe(16)
  })
  it('모르는 이름을 알려 준다', () => {
    try { parseFormula('[키] * k', t); expect.unreachable() } catch (e) { expect(e).toBeInstanceOf(Unknown); expect((e as Unknown).word).toBe('k') }
  })
  it('이름을 바꿀 때 열 이름과 글자는 건드리지 않는다', () => {
    expect(renameIn('a * [a 점수] + ab + "a" - a', 'a', '기준')).toBe('기준 * [a 점수] + ab + "a" - 기준')
    expect(badName('x', [])).toBeTruthy(); expect(badName('1a', [])).toBeTruthy(); expect(badName('a', ['a'])).toBeTruthy(); expect(badName('기준', ['a'])).toBe('')
    expect(freeName(['a', 'b'])).toBe('c')
  })
  it('칸이 읽기 쉽고 값은 범위를 벗어나지 않는다', () => {
    expect([0.03, 1, 1.2, 37, 51].map(roundUp)).toEqual([0.05, 1, 2, 50, 100])
    const s = newSlider('a')
    expect(stepOf(s)).toBe(0.05)
    expect([snap(s, 0.30000001), snap(s, 99), snap(s, -3)]).toEqual([0.3, 10, 0])
    expect(readSliders([{ name: 'a', value: 1, min: 0, max: 0 }, { name: 'b', value: NaN, min: 0, max: 1 }, null, s])).toEqual([s])
    expect(readSliders('x')).toEqual([])
  })
  it('축은 벗어나거나 많이 작아질 때만 다시 잡는다', () => {
    expect(hold([0, 10], [1, 9])).toEqual([0, 10])
    expect(hold([0, 10], [0, 12])[1]).toBeGreaterThan(12)
    expect(hold([0, 10], [0, 1])).toEqual([0, 1])
  })
})
describe('나란히 보기', () => {
  it('숫자로 적힌 반도 나눌 수 있고, 가짓수가 많은 열은 뺀다', () => {
    expect(panelable(t).map(c => c.name)).toEqual(['반', '성별'])
    const p = panelsOf(t, '반')!
    expect(p.names).toEqual(['반 1', '반 2', '반 3'])
    expect(Array.from(p.code.slice(0, 4))).toEqual([0, 1, 2, 0])
    expect(panelsOf(t, '키')).toBeNull(); expect(panelsOf(t, '없음')).toBeNull(); expect(panelsOf(t, '')).toBeNull()
  })
  it('그래프가 서로 겹치지 않고 창을 벗어나지 않는다', () => {
    const pad = { l: 56, r: 16, t: 12, b: 44 }
    for (let n = 2; n <= 12; n++) for (const [w, h] of [[820, 400], [390, 420]]) {
      const l = layout(n, w, h, pad)
      for (const a of l) {
        expect(a.r - a.l).toBeGreaterThan(40); expect(a.b - a.t).toBeGreaterThan(20)
        expect(a.r).toBeLessThanOrEqual(w - pad.r + 0.01); expect(a.b).toBeLessThanOrEqual(h - pad.b + 0.01)
        for (const b of l) if (a.k < b.k) expect(a.r <= b.l || a.b <= b.t).toBe(true)
      }
    }
    expect(columnsFor(3, 560, 330, 190)).toBe(3)
  })
})
