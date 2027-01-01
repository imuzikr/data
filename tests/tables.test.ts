import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compute, parseFormula } from '../src/core/formula'
import { continuize, discretize } from '../src/core/recode'
import { present } from '../src/core/stats'
import { STATS, along, columnStats, density, groupBy, lines, readDate, summary } from '../src/core/summary'
import { buildTable, catCol, cell, numCol, parseDelimited, type Table } from '../src/core/table'
import { run } from '../src/engine/run'
import { importance, rocCurve } from '../src/ml/inspect'
import { train } from '../src/ml/models'

const ref = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8')).tables
const load = (n: string, y: string, drop: string[] = []): Table => {
  const t = buildTable(n, parseDelimited(readFileSync(new URL(`../src/datasets/${n}.csv`, import.meta.url), 'utf8')), { [y]: { role: 'target' } })
  return { ...t, cols: t.cols.filter(c => !drop.includes(c.name)) }
}
const col = (t: Table, n: string) => t.cols.find(c => c.name === n)!
const near = (a: ArrayLike<number>, b: (number | null)[], tol = 1e-9) => {
  expect(a.length).toBe(b.length)
  b.forEach((v, i) => (v === null ? expect(a[i]).toBeNaN() : expect(Math.abs(a[i] - v)).toBeLessThan(tol * Math.max(1, Math.abs(v)))))
}
const penguins = load('penguins', '종'), iris = load('iris', '품종')
const MASS = '몸무게(g)'

describe('pandas, scikit-learn, scipy와 비교', () => {
  it('열 통계', () => {
    const list = columnStats(penguins)
    for (const [name, v] of Object.entries<number[]>(ref.stats)) { const c = list.find(c => c.name === name)!; near([c.mean, c.median, c.sd, c.min, c.max, c.distinct, c.missing], v) }
    expect(list.find(c => c.name === '섬')!.bars.flat().reduce((a, b) => a + b)).toBe(penguins.n)
  })
  it('묶어서 계산과 막대그래프', () => {
    const keys = [col(penguins, '종'), col(penguins, '섬')], values = penguins.cols.filter(c => c.kind === 'num')
    const out = groupBy(penguins, keys, values, STATS.map(s => s[0]))
    const at = ref.groups.map(([a, b]: string[]) => Array.from({ length: out.n }, (_, i) => i).find(i => cell(out.cols[0], i) === a && cell(out.cols[1], i) === b))
    expect(out.n).toBe(ref.groups.length)
    near(at.map((i: number) => col(out, '행 수').num[i]), ref.count)
    for (const c of values) for (const [s, label] of STATS) {
      if (s === 'count') continue
      near(at.map((i: number) => col(out, `${c.name} ${label}`).num[i]), ref.agg[`${c.name}/${s}`])
      const b = summary(penguins, keys[0], c, s, keys[1])
      near(ref.groups.map(([p, q]: string[]) => b.cells[b.names.indexOf(p)][b.parts.indexOf(q)].value), ref.agg[`${c.name}/${s}`])
    }
  })
  it('구간 나누기', () => {
    const w = discretize(penguins, { way: 'width', k: 4, by: {} }).info.find(c => c.name === MASS)!
    expect(w.sizes).toEqual(ref.width)
    const f = discretize(iris, { way: 'freq', k: 3, by: {} }).info.find(c => c.name === '꽃잎 길이')!
    // 같은 값이 많으면 경계를 어디에 둘지가 달라진다. pandas의 qcut보다 고르지 않으면 안 된다.
    const uneven = (v: number[]) => Math.max(...v.map(x => Math.abs(x - iris.n / 3)))
    expect(f.sizes.reduce((a, b) => a + b)).toBe(iris.n)
    expect(uneven(f.sizes)).toBeLessThanOrEqual(uneven(ref.freq))
  })
  it('표준화와 0/1 열', () => {
    near(col(continuize(penguins, { cat: 'onehot', num: 'std', by: {} }).table, MASS).num, ref.std)
    const { table } = continuize(penguins, { cat: 'onehot', num: 'unit', by: {} })
    near(col(table, MASS).num, ref.unit)
    for (const [k, v] of Object.entries<number[]>(ref.onehot)) near(col(table, `섬=${k}`).num, v)
  })
  it('바이올린의 밀도', () => near(density(present(col(penguins, MASS).num), 1, 2000, 7000, 100), ref.kde, 1e-12))
  it('행마다의 실루엣', () => near(col((run('silhouette', '', { col: '품종', scale: true }, { data: [iris] }, new Map()).outputs.data as Table), '실루엣').num, ref.silhouette))
  it('ROC 곡선', () => ref.roc.forEach(([f, t]: number[][], k: number) => {
    const c = rocCurve(col(iris, '품종').num, Float64Array.from(ref.half, (p: number[]) => p[k]), k)
    near(c.map(p => p[0]), f); near(c.map(p => p[1]), t)
  }))
  it('속성 중요도', () => {
    const t = load('study', '시험 점수', ['학원'])
    const r = importance(train({ algo: 'linear', name: 'L', reg: 'none', strength: 1 } as any, t), t, 100)
    expect(r.base).toBeCloseTo(ref.base, 6)
    for (const x of r.list) expect(Math.abs(x.drop - ref.importance[x.name])).toBeLessThan(0.04)
  })
})

describe('계산 열', () => {
  const t: Table = { name: 't', n: 3, ids: Int32Array.of(0, 1, 2), cols: [numCol('키(cm)', [160, 170, NaN]), numCol('몸무게', [50, 70, 60]), numCol('몸', [1, 2, 3]), catCol('반', [0, 1, 0], ['가', '나'])] }
  const at = (src: string, i = 0) => parseFormula(src, t)(i)
  it('우선순위와 결합 순서', () => {
    expect(at('2 + 3 * 4')).toBe(14); expect(at('(2 + 3) × 4')).toBe(20); expect(at('10 - 3 - 2')).toBe(5); expect(at('2 ^ 3 ^ 2')).toBe(512)
    expect(at('-2 ^ 2')).toBe(-4); expect(at('2 ** 3 * 2')).toBe(16); expect(at('12 ÷ 4 / 3')).toBe(1); expect(at('-7 % 3')).toBe(2)
  })
  it('열 이름은 괄호로 감싸도, 그대로 써도 된다', () => {
    expect(at('몸무게 / ([키(cm)] / 100) ^ 2')).toBeCloseTo(19.53125, 9)
    expect(at('키(cm) + 몸')).toBe(161)
  })
  it('함수와 조건', () => {
    expect(at('반올림(몸무게 / 3, 1)')).toBe(16.7); expect(at('round(-2.5)')).toBe(-3); expect(at('제곱근(9) + max(1, 몸, 5)')).toBe(8)
    expect(compute('만약(몸무게 >= 60 그리고 반 = "가", "예1", "아니")', 'q', t).col.cats).toEqual(['아니', '예1'])
    expect(Array.from(compute('만약(몸무게 >= 60, "큼", "작음")', 'q', t).col.num)).toEqual([0, 1, 1])
  })
  it('빈칸은 빈칸으로, 0으로 나눈 값도 빈칸으로', () => {
    expect(compute('[키(cm)] * 2', 'q', t).empty).toBe(1)
    expect(compute('1 / (몸 - 1)', 'q', t).empty).toBe(1)
  })
  it.each([['몸무게 +', /끝났/], ['몸무게 몸무게', /기호/], ['[없는 열]', /없습니다/], ['(1 + 2', /\)/], ['반 * 2', /글자/], ['alert(1)', /함수/], ['constructor(1)', /함수/], ['"가', /따옴표/]])('잘못 쓴 식을 알려 준다: %s', (src, why) => expect(() => compute(src, 'q', t)).toThrow(why))
})

describe('구간과 꺾은선', () => {
  it('직접 정한 경계와 이름', () => {
    const r = discretize(penguins, { way: 'freq', k: 3, by: { [MASS]: { way: 'custom', k: 3, cuts: '5000, 3500', names: '하, 중, 상' } } })
    const c = col(r.table, MASS), v = col(penguins, MASS).num
    expect(c.cats).toEqual(['하', '중', '상'])
    v.forEach((x, i) => (Number.isNaN(x) ? expect(c.num[i]).toBeNaN() : expect(c.num[i]).toBe(x < 3500 ? 0 : x < 5000 ? 1 : 2)))
    expect(col(discretize(penguins, { way: 'freq', k: 3, by: { [MASS]: { way: 'custom', k: 3, cuts: '4000', names: '하, 중, 상' } } }).table, MASS).cats).toEqual(['4000 미만', '4000 이상'])
  })
  it('날짜를 읽고 순서대로 잇는다', () => {
    expect(readDate('2024년 3월 1일')).toBe(Date.UTC(2024, 2, 1)); expect(readDate('2024.3')).toBe(Date.UTC(2024, 2, 1)); expect(readDate('13-2024')).toBeNaN()
    const t = buildTable('t', [['날짜', '값'], ['2024-02-01', '3'], ['2024-01-01', '1'], ['2024-02-01', '5']], {})
    const { at, scale } = along(t, t.cols[0])
    expect(scale.kind).toBe('date')
    expect(lines(t, at, t.cols[1])[0].points.map(p => [p.y, p.n, p.lo, p.hi])).toEqual([[1, 1, 1, 1], [4, 2, 3, 5]])
  })
})
