import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildTable, parseDelimited, takeRows, type Table } from '../src/core/table'
import { encode, fitEncoder } from '../src/ml/encode'
import { backward, room } from '../src/ml/neural'
import { predict, train, type Learner } from '../src/ml/models'
import { pca } from '../src/ml/pca'
import { decide, type SvmFit } from '../src/ml/svm'

const ref = JSON.parse(readFileSync(new URL('./reference.json', import.meta.url), 'utf8'))
const load = (n: string, y: string, drop: string[] = []): Table => {
  const t = buildTable(n, parseDelimited(readFileSync(new URL(`../src/datasets/${n}.csv`, import.meta.url), 'utf8')), { [y]: { role: 'target' } })
  return { ...t, cols: t.cols.filter(c => !drop.includes(c.name)) }
}
const every2 = (t: Table, o: number) => takeRows(t, Array.from({ length: t.n }, (_, i) => i).filter(i => i % 2 === o))
const worst = (a: ArrayLike<number>, b: number[]) => { expect(a.length).toBe(b.length); return b.reduce((m, v, i) => Math.max(m, Math.abs(a[i] - v)), 0) }
const y = (t: Table) => t.cols.find(c => c.role === 'target')!.num
const accuracy = (l: Learner, t: Table) => { const b = every2(t, 1), p = predict(train(l, every2(t, 0)), b).value; return p.reduce((s, v, i) => s + +(v === y(b)[i]), 0) / b.n }
const r2 = (l: Learner, t: Table) => { const b = every2(t, 1), p = predict(train(l, every2(t, 0)), b).value, m = y(b).reduce((a, c) => a + c, 0) / b.n; return 1 - p.reduce((s, v, i) => s + (v - y(b)[i]) ** 2, 0) / y(b).reduce((s, v) => s + (v - m) ** 2, 0) }

const SVM = { algo: 'svm', name: 'S', kernel: 'rbf', C: 1, gamma: 0, degree: 3, eps: 0.1 } as const
const FOREST: Learner = { algo: 'forest', name: 'F', trees: 100, maxDepth: 30, minLeaf: 1, mtry: 0 }
const NEURAL: Learner = { algo: 'neural', name: 'N', layers: 1, units: 16, act: 'relu', alpha: 0.0001, epochs: 200 }

describe.each(['iris', 'wine'])('새 모델을 scikit-learn과 비교: %s', name => {
  const t = load(name, '품종')
  const r = ref[name]
  it.each(['linear', 'rbf', 'poly'] as const)('SVM 경계까지의 점수: %s', kernel => {
    const m = train({ ...SVM, kernel }, t)
    const p = m.encoder.names.length
    const X = encode(m.encoder, t)
    for (let i = 0; i < t.n; i++) expect(worst(decide(m as unknown as SvmFit, X, i * p, p), r.svm[kernel][i])).toBeLessThan(0.02)
    const q = predict(m, t)
    for (let i = 0; i < t.n; i++) expect(q.proba.reduce((s, v) => s + v[i], 0)).toBeCloseTo(1, 6)
  })
  it('SVM 정확도', () => expect(Math.abs(accuracy(SVM, t) - r.svm_acc)).toBeLessThan(0.03))
  it('나이브 베이즈 확률', () => predict(train({ algo: 'bayes', name: 'B' }, t), t).proba.forEach((v, k) => expect(worst(v, r.bayes.map((x: number[]) => x[k]))).toBeLessThan(1e-7)))
  it('랜덤 포레스트 정확도와 중요도', () => {
    expect(accuracy(FOREST, t)).toBeGreaterThanOrEqual(Math.min(...r.forest_acc) - 0.02)
    const m = train(FOREST, t) as any
    const names = t.cols.filter(c => c.role === 'feature').map(c => c.name)
    for (const f of m.importance) expect(Math.abs(f.share - r.importance[names.indexOf(f.name)])).toBeLessThan(0.07)
    expect(m.oob).toBeGreaterThan(0.9)
  })
  it('신경망 정확도', () => expect(accuracy(NEURAL, t)).toBeGreaterThanOrEqual(Math.min(...r.neural_acc) - 0.02))
  it.each([['pca', true], ['pca_raw', false]] as const)('주성분 분석: %s', (k, scale) => {
    const q = pca(t, scale), s = r[k]
    expect(worst(q.ratio, s.ratio)).toBeLessThan(1e-9)
    q.loadings.forEach((w, i) => {
      const sign = Math.sign(w.reduce((a, v, j) => a + v * s.w[i][j], 0))
      expect(worst(w.map(v => v * sign), s.w[i])).toBeLessThan(1e-6)
      expect(worst(q.scores[i].map(v => v * sign), s.scores[i])).toBeLessThan(1e-4)
    })
  })
})

it('숫자를 맞히는 SVM, 랜덤 포레스트, 신경망', () => {
  const t = load('study', '시험 점수', ['학원'])
  expect(worst(predict(train(SVM, t), t).value, ref.study.svr)).toBeLessThan(0.05)
  expect(r2(FOREST, t)).toBeGreaterThan(Math.min(...ref.study.forest) - 0.03)
  expect(r2(NEURAL, t)).toBeGreaterThan(Math.min(...ref.study.neural) - 0.03)
  expect(() => train({ algo: 'bayes', name: 'B' }, t)).toThrow('나이브 베이즈는 범주')
})
it('범주형 특성의 나이브 베이즈', () => {
  const t = buildTable('c', parseDelimited('a,b,y\n' + [...'xxyyzzxyzx'].map((a, i) => `${a},${'ppqqpqpqqp'[i]},${'NNYYYNNYYN'[i]}`).join('\n')), { y: { role: 'target' } })
  predict(train({ algo: 'bayes', name: 'B' }, t), t).proba.forEach((v, k) => expect(worst(v, ref.nominal.map((x: number[]) => x[k]))).toBeLessThan(1e-9))
})
it.each(['relu', 'tanh', 'logistic'] as const)('신경망의 기울기가 숫자로 구한 기울기와 같다: %s', act => {
  const t = load('iris', '품종'), e = fitEncoder(t, true), X = encode(e, t)
  const sizes = [4, 5, 3, 3]
  let s = 1
  const W = sizes.slice(1).map((b, l) => Float64Array.from({ length: b * (sizes[l] + 1) }, () => Math.sin(s++ * 1.7)))
  const g = W.map(w => new Float64Array(w.length))
  const f = { sizes, act, W }, H = room(sizes), D = room(sizes)
  const loss = () => backward(f, X, 40, 1, 3, H, D, W.map(w => new Float64Array(w.length)))
  backward(f, X, 40, 1, 3, H, D, g)
  W.forEach((w, l) => w.forEach((v, j) => { w[j] = v + 1e-6; const a = loss(); w[j] = v - 1e-6; const b = loss(); w[j] = v; expect(g[l][j]).toBeCloseTo((a - b) / 2e-6, 5) }))
})
