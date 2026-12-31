import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildTable, parseDelimited, takeRows, type Table } from '../src/core/table'
import { classScores, evaluate } from '../src/ml/evaluate'
import { predict, train, type Learner } from '../src/ml/models'

const ref = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8'))
const load = (n: string, y: string): Table =>
  buildTable(n, parseDelimited(readFileSync(new URL(`../src/datasets/${n}.csv`, import.meta.url), 'utf8')), { [y]: { role: 'target' } })
const every2 = (t: Table, o: number) => takeRows(t, Array.from({ length: t.n }, (_, i) => i).filter(i => i % 2 === o))
const near = (a: ArrayLike<number>, b: number[], tol: number) => {
  expect(a.length).toBe(b.length)
  let worst = 0
  for (let i = 0; i < b.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]))
  expect(worst).toBeLessThan(tol)
}
const col = (m: number[][], k: number) => m.map(r => r[k])
const LOG: Learner = { algo: 'logistic', name: 'L', C: 1 }
const TREE: Learner = { algo: 'tree', name: 'T', maxDepth: 4, minLeaf: 2, minSplit: 5, majority: 100 }

describe.each(['iris', 'wine'])('scikit-learn과 비교: %s', name => {
  const t = load(name, '품종')
  const r = ref[name]
  it('로지스틱 회귀 확률', () => {
    const p = predict(train(LOG, t), t)
    p.proba.forEach((v, k) => near(v, col(r.logistic, k), 1e-4))
    const y = t.cols.find(c => c.role === 'target')!
    const s = classScores(y.num, p.value, p.proba)
    for (const k in r.scores) expect(s[k]).toBeCloseTo(r.scores[k], 4)
  })
  it('범주가 둘인 로지스틱 회귀', () => {
    const y = t.cols.find(c => c.role === 'target')!
    const rows = Array.from({ length: t.n }, (_, i) => i).filter(i => y.num[i] !== 0)
    const sub = takeRows(t, rows)
    sub.cols = sub.cols.map(c => (c.role === 'target' ? { ...c, cats: c.cats.slice(1), num: c.num.map(v => v - 1) } : c))
    near(predict(train(LOG, sub), sub).proba[1], r.binary, 1e-4)
  })
  it('k-최근접 이웃 확률', () => {
    const p = predict(train({ algo: 'knn', name: 'K', k: 5, metric: 'euclidean', weights: 'distance' }, every2(t, 0)), every2(t, 1))
    p.proba.forEach((v, k) => near(v, col(r.knn, k), 1e-9))
  })
  it('결정 트리 정확도가 scikit-learn의 범위 안에 있다', () => {
    const b = every2(t, 1)
    const p = predict(train(TREE, every2(t, 0)), b)
    const y = b.cols.find(c => c.role === 'target')!
    const acc = p.value.reduce((s, v, i) => s + +(v === y.num[i]), 0) / b.n
    expect(acc).toBeGreaterThanOrEqual(Math.min(...r.tree_acc) - 0.03)
  })
})

describe('scikit-learn과 비교: 회귀', () => {
  const t = load('study', '시험 점수')
  const noCat = { ...t, cols: t.cols.filter(c => c.kind === 'num') }
  it('선형 회귀', () => {
    const m = train({ algo: 'linear', name: 'L', alpha: 0 }, t)
    near(predict(m, t).value, ref.study.linear, 1e-5)
    expect(m.algo === 'linear' && m.r2).toBeCloseTo(ref.study.r2, 8)
  })
  it('L2 선형 회귀', () => near(predict(train({ algo: 'linear', name: 'L', alpha: 10 }, t), t).value, ref.study.ridge, 1e-5))
  it('k-최근접 이웃', () => near(predict(train({ algo: 'knn', name: 'K', k: 5, metric: 'euclidean', weights: 'uniform' }, every2(noCat, 0)), every2(noCat, 1)).value, ref.study.knn, 1e-9))
  it('결정 트리', () => near(predict(train({ ...TREE, maxDepth: 3, minLeaf: 5, minSplit: 2 } as Learner, noCat), noCat).value, ref.study.tree, 1e-9))
})

describe('평가', () => {
  const t = load('iris', '품종')
  it('교차 검증은 모든 행을 한 번씩 평가하고 범주를 고르게 나눈다', () => {
    const e = evaluate([TREE, LOG], t, undefined, { scheme: 'cv', folds: 5, trainPct: 70 })
    expect(new Set(e.data.ids).size).toBe(150)
    expect(e.runs.every(r => r.scores.ca > 0.9)).toBe(true)
  })
  it('무작위 분할은 비율을 지킨다', () => {
    const e = evaluate([TREE], t, undefined, { scheme: 'split', folds: 5, trainPct: 70 })
    expect(e.data.n).toBe(45)
    expect([0, 1, 2].map(k => e.actual.filter(v => v === k).length)).toEqual([15, 15, 15])
  })
  it('목표와 맞지 않는 모델은 이유를 알려 준다', () => {
    expect(evaluate([{ algo: 'linear', name: 'x', alpha: 0 }], t, undefined, { scheme: 'cv', folds: 5, trainPct: 70 }).runs[0].error).toContain('선형 회귀는 숫자')
  })
  it('1만 행 × 20열 속도', () => {
    const n = 10000
    const w = load('wine', '품종')
    const big = takeRows(w, Array.from({ length: n }, (_, i) => i % w.n))
    big.cols = big.cols.flatMap((c, j) => (c.role === 'target' ? [c] : [c, ...(j < 7 ? [{ ...c, name: c.name + '2' }] : [])]))
    for (const c of big.cols) if (c.kind === 'num') c.num = c.num.map((v, i) => v * (1 + 0.3 * Math.sin(i * 12.9898 + v)))
    for (const l of [TREE, LOG, { algo: 'knn', name: 'K', k: 5, metric: 'euclidean', weights: 'uniform' } as Learner]) {
      const s = performance.now()
      evaluate([l], big, undefined, { scheme: 'cv', folds: 5, trainPct: 70 })
      console.log(l.algo, Math.round(performance.now() - s), 'ms')
    }
  }, 60000)
})
