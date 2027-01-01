import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ROW, correlations, dropUnused, guessPair, impute, merge, sample, stack, type SampleSettings } from '../src/core/ops'
import { buildTable, cell, parseDelimited, takeRows, type Table } from '../src/core/table'
import { evaluate } from '../src/ml/evaluate'
import { encode, fitEncoder } from '../src/ml/encode'
import { kmeans, silhouettes } from '../src/ml/kmeans'
import { predict, train, type Learner } from '../src/ml/models'

const ref = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8'))
const load = (n: string, y: string): Table => buildTable(n, parseDelimited(readFileSync(new URL(`../src/datasets/${n}.csv`, import.meta.url), 'utf8')), { [y]: { role: 'target' } })
const csv = (s: string) => buildTable('t', parseDelimited(s))
const rows = (t: Table) => Array.from({ length: t.n }, (_, i) => t.cols.map(c => cell(c, i)).join('|'))
const count = (t: Table, n: string) => { const c = t.cols.find(c => c.name === n)!; return c.cats.map((_, k) => c.num.filter(v => v === k).length) }

describe('데이터 샘플러', () => {
  const t = load('iris', '품종')
  const s: SampleSettings = { mode: 'pct', pct: 70, size: 30, replace: false, folds: 10, unused: 1, stratify: true, seed: 42 }
  it('비율대로 겹치지 않게 나누고 목표의 비율을 지킨다', () => {
    const { pick, rest } = sample(t, s)
    expect([pick.n, rest.n]).toEqual([105, 45])
    expect(new Set([...pick.ids, ...rest.ids]).size).toBe(150)
    expect(count(pick, '품종')).toEqual([35, 35, 35])
  })
  it('씨앗이 같으면 같고 다르면 다르다', () => {
    expect([...sample(t, s).pick.ids]).toEqual([...sample(t, s).pick.ids])
    expect([...sample(t, { ...s, seed: 7 }).pick.ids]).not.toEqual([...sample(t, s).pick.ids])
  })
  it('개수, 복원 추출, 부트스트랩', () => {
    expect(sample(t, { ...s, mode: 'size' }).pick.n).toBe(30)
    expect(sample(t, { ...s, mode: 'size', size: 999 }).pick.n).toBe(150)
    expect(sample(t, { ...s, mode: 'size', size: 400, replace: true }).pick.n).toBe(400)
    const b = sample(t, { ...s, mode: 'boot' })
    expect(b.pick.n).toBe(150)
    expect(new Set(b.pick.ids).size + b.rest.n).toBe(150)
    expect(b.rest.n).toBeGreaterThan(35)
  })
  it('교차 검증 묶음의 나머지를 모으면 전체가 된다', () => {
    const all = Array.from({ length: 10 }, (_, k) => sample(t, { ...s, mode: 'cv', unused: k + 1 }).rest)
    expect(all.every(r => r.n === 15)).toBe(true)
    expect(new Set(all.flatMap(r => [...r.ids])).size).toBe(150)
    expect(count(all[3], '품종')).toEqual([5, 5, 5])
  })
})

describe('데이터 합치기', () => {
  const a = csv('이름,반,점수\n가,1,90\n나,2,80\n다,2,70\n라,,60\n')
  const b = csv('반,담임,점수\n1,김,5\n2,이,6\n3,박,7\n')
  it('왼쪽 행을 지키며 열을 붙인다', () => {
    const r = merge(a, b, 'left', [['반', '반']])
    expect(r.table.cols.map(c => c.name)).toEqual(['이름', '반', '점수', '담임', '점수 (2)'])
    expect(rows(r.table)).toEqual(['가|1|90|김|5', '나|2|80|이|6', '다|2|70|이|6', '라||60||'])
    expect(r.matched).toBe(3)
  })
  it('양쪽에 있는 행만, 또는 모든 행을 남긴다', () => {
    expect(rows(merge(a, b, 'inner', [['반', '반']]).table)).toHaveLength(3)
    const o = merge(a, b, 'outer', [['반', '반']])
    expect(rows(o.table)).toEqual(['가|1|90|김|5', '나|2|80|이|6', '다|2|70|이|6', '라||60||', '|3||박|7'])
    expect(new Set(o.table.ids).size).toBe(5)
  })
  it('짝이 여럿이면 inner는 모두, left는 첫 번째만 쓴다', () => {
    expect(merge(b, a, 'inner', [['반', '반']]).table.n).toBe(3)
    const l = merge(b, a, 'left', [['반', '반']])
    expect([l.table.n, l.many]).toEqual([3, 1])
  })
  it('기준 열을 알아서 고르고, 없으면 행 번호로 맞춘다', () => {
    expect(guessPair(a, b)).toEqual(['반', '반'])
    expect(guessPair(b, a)).toEqual(['점수', '점수'])
    expect(rows(merge(csv('x\n1\n2\n'), csv('y\n5\n6\n7\n'), 'outer', []).table)).toEqual(['1|5', '2|6', '|7'])
    expect(merge(a, b, 'inner', [['반', '반'], ['점수', ROW]]).table.n).toBe(0)
  })
  it('없는 열을 기준으로 삼으면 알려 준다', () => expect(() => merge(a, b, 'left', [['없음', '반']])).toThrow('없음'))
})

describe('결측치 처리', () => {
  const t = buildTable('t', parseDelimited('키,성별,메모,점수\n150,여,a,1\n,남,b,2\n170,남,,3\n190,,d,\n190,남,e,5\n'), { 점수: { role: 'target' }, 메모: { kind: 'text' } })
  const go = (all: string, by = {}, value = {}) => impute(t, { all, by, value })
  const get = (r: ReturnType<typeof go>, n: string) => r.table.cols.find(c => c.name === n)!
  it('평균, 중앙값, 가장 흔한 값', () => {
    expect(get(go('mean'), '키').num[1]).toBe(175)
    expect(get(go('median'), '키').num[1]).toBe(180)
    expect(get(go('mode'), '키').num[1]).toBe(190)
    expect(cell(get(go('mean'), '성별'), 3)).toBe('남')
  })
  it('목표와 글자 열은 따로 정할 때만 바꾼다', () => {
    expect(get(go('mean'), '점수').num[3]).toBeNaN()
    expect(get(go('mean'), '메모').text[2]).toBe('')
    expect(go('drop').table.n).toBe(3)
    expect(go('drop', { 점수: 'drop', 메모: 'drop' }).table.n).toBe(2)
  })
  it('직접 정한 값은 새 범주로도 채운다', () => {
    const r = go('keep', { 성별: 'value', 키: 'value' }, { 성별: '모름', 키: '0' })
    expect(cell(get(r, '성별'), 3)).toBe('모름')
    expect(get(r, '키').num[1]).toBe(0)
    expect(get(go('keep', { 키: 'value' }), '키').num[1]).toBeNaN()
  })
})

it('상관계수가 pandas와 같다', () => {
  const t = load('penguins', '종')
  for (const m of ['pearson', 'spearman'] as const) correlations(t, m).r.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(ref.corr[m][i][j], 10)))
})
it('쓰지 않는 범주를 뺀다', () => {
  const t = load('iris', '품종')
  const y = dropUnused(takeRows(t, [60, 120])).cols[4]
  expect([y.cats.length, ...y.num]).toEqual([2, 0, 1])
})

describe.each([['iris'], ['wine']])('k-평균과 점수를 scikit-learn과 비교: %s', n => {
  const t = load(n, '품종')
  const base = { auto: true, k: 3, from: 2, to: 4, init: 'plus' as const, runs: 30, iters: 300, scale: true }
  it('거리 제곱합과 실루엣', () => {
    const r = kmeans(t, base)
    r.scores.forEach((x, i) => {
      expect(x.inertia / ref[n].kmeans[i].inertia).toBeCloseTo(1, 3)
    })
    // 제곱합이 거의 같은 답이 여럿일 수 있어, 실루엣 계산은 같은 묶음을 놓고 비교한다.
    const e = fitEncoder(t, true), X = encode(e, t)
    const known = ref[n].kmeans as { k: number; labels: number[]; silhouette: number }[]
    silhouettes(X, e.names.length, Array.from({ length: t.n }, (_, i) => i), known.map(x => ({ k: x.k, label: x.labels }))).forEach((v, i) => expect(v).toBeCloseTo(known[i].silhouette, 9))
    expect(r.sizes.reduce((a, b) => a + b)).toBe(t.n)
  })
  it('범주 하나만 볼 때의 점수', () => {
    const r = evaluate([{ algo: 'logistic', name: 'L', C: 1 }], t, undefined, { scheme: 'train', folds: 5, trainPct: 70 })
    r.runs[0].by!.forEach((s, k) => { for (const m in ref[n].by[k]) expect(s[m]).toBeCloseTo(ref[n].by[k][m], 4) })
  })
  it('가장 큰 차이로 재는 k-최근접 이웃(크기 맞춤 없이)', () => {
    const half = (o: number) => takeRows(t, Array.from({ length: t.n }, (_, i) => i).filter(i => i % 2 === o))
    const p = predict(train({ algo: 'knn', name: 'K', k: 5, metric: 'chebyshev', weights: 'distance', scale: false }, half(0)), half(1))
    // 거리가 같은 이웃은 고르는 순서가 구현마다 달라, 대부분 같은지 본다.
    const same = Array.from({ length: p.value.length }, (_, i) => p.proba.every((v, k) => Math.abs(v[i] - ref[n].chebyshev[i][k]) < 1e-6)).filter(Boolean).length
    expect(same / p.value.length).toBeGreaterThan(0.9)
  })
})

describe('평가와 규제 옵션', () => {
  const t = load('iris', '품종')
  const K: Learner = { algo: 'knn', name: 'K', k: 5, metric: 'euclidean', weights: 'uniform' }
  it('하나씩 빼기와 되풀이', () => {
    const loo = evaluate([K], t, undefined, { scheme: 'loo', folds: 5, trainPct: 70 })
    expect(loo.actual.length).toBe(150)
    expect(loo.runs[0].scores.ca).toBeGreaterThan(0.93)
    expect(evaluate([K], t, undefined, { scheme: 'split', folds: 5, trainPct: 70, repeats: 4 }).actual.length).toBe(180)
  })
  it('라쏘가 scikit-learn과 같고, 세게 걸면 계수가 0이 된다', () => {
    const s = load('study', '시험 점수')
    const p = predict(train({ algo: 'linear', name: 'L', alpha: 1, reg: 'l1' }, s), s)
    p.value.forEach((v, i) => expect(v).toBeCloseTo(ref.study.lasso[i], 4))
    const m = train({ algo: 'linear', name: 'L', alpha: 1000, reg: 'l1' }, s)
    expect(m.algo === 'linear' && m.coef.every(c => c === 0)).toBe(true)
  })
})

describe('아래로 이어 붙이기', () => {
  const a = csv('이름,점수,반\n가,80,1반\n나,90,1반\n'), b = csv('점수,이름,키\n70,다,160\n60,라,170\n')
  it('이름이 같은 열끼리 맞추고 없는 열은 비운다', () => {
    const r = stack([a, b], 'all', true)
    expect(r.table.n).toBe(4)
    expect(r.table.cols.map(c => c.name)).toEqual(['이름', '점수', '반', '키', '출처'])
    expect(Array.from(r.table.cols[1].num)).toEqual([80, 90, 70, 60])
    expect(r.partial).toEqual(['반', '키'])
    expect(r.table.cols[2].num[2]).toBeNaN()
    expect(new Set(r.table.cols[4].cats).size).toBe(2)
  })
  it('모두에 있는 열만 남기고 세 개도 쌓는다', () => expect(stack([a, b, a], 'both', false).table.cols.map(c => [c.name, Math.max(c.num.length, c.text.length)])).toEqual([['이름', 6], ['점수', 6]]))
  it('종류가 다르면 글자로 맞춘다', () => {
    const r = stack([csv('x\n1\n2\n'), csv('x\n가\n가\n나\n나\n')], 'all', false)
    expect(r.changed).toEqual(['x'])
    expect(r.table.cols[0].kind).not.toBe('num')
  })
  it('같은 열이 없으면 알려 준다', () => expect(() => stack([csv('x\n1\n2\n'), csv('y\n1\n2\n')], 'both', false)).toThrow('이름이 같은 열'))
})
