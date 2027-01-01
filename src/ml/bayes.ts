import type { Encoder } from './encode'

/** 특성마다 범주별 모양. 숫자는 [평균, 분산], 범주는 값마다의 조건부 확률. */
export type Likelihood = { name: string; kind: 'num' | 'cat'; values: string[]; by: number[][] }
export interface BayesFit { prior: number[]; features: Likelihood[] }

/** 범주형 특성에는 모든 값에 1을 더해 센다. 한 번도 못 본 값 때문에 확률이 0이 되는 것을 막는다. */
export function fitBayes(X: Float64Array, y: Float64Array, e: Encoder, K: number): BayesFit {
  const n = y.length, p = e.names.length
  const size = new Array<number>(K).fill(0)
  for (const c of y) size[c]++
  let j = 0, widest = 0
  const features = e.parts.map(q => {
    const at = j
    j += q.kind === 'num' ? 1 : q.cats.length
    if (q.kind === 'cat') {
      const by = size.map(c => q.cats.map(() => 1 / (c + q.cats.length)))
      for (let i = 0; i < n; i++) for (let v = 0; v < q.cats.length; v++) if (X[i * p + at + v]) by[y[i]][v] += 1 / (size[y[i]] + q.cats.length)
      return { name: q.name, kind: q.kind, values: q.cats, by }
    }
    const m = new Array<number>(K).fill(0), s = new Array<number>(K).fill(0)
    let all = 0, spread = 0
    for (let i = 0; i < n; i++) { m[y[i]] += X[i * p + at] / size[y[i]]; all += X[i * p + at] / n }
    for (let i = 0; i < n; i++) { s[y[i]] += (X[i * p + at] - m[y[i]]) ** 2 / size[y[i]]; spread += (X[i * p + at] - all) ** 2 / n }
    widest = Math.max(widest, spread)
    return { name: q.name, kind: q.kind, values: [], by: size.map((_, c) => [m[c], s[c]]) }
  })
  // 분산이 0이면 나눌 수 없으므로 아주 조금 더한다(scikit-learn과 같은 양).
  for (const f of features) if (f.kind === 'num') for (const b of f.by) b[1] += 1e-9 * widest || 1e-12
  return { prior: size.map(c => c / n), features }
}

export function bayesProba(f: BayesFit, X: Float64Array, o: number): number[] {
  const z = f.prior.map(v => Math.log(v))
  let j = o
  for (const q of f.features) {
    if (q.kind === 'num') { for (let c = 0; c < z.length; c++) { const [m, v] = q.by[c]; if (f.prior[c]) z[c] -= 0.5 * Math.log(2 * Math.PI * v) + (X[j] - m) ** 2 / (2 * v) } j++ }
    else { const v = q.values.findIndex((_, i) => X[j + i]); for (let c = 0; c < z.length; c++) z[c] += Math.log(q.by[c][v]); j += q.values.length }
  }
  const top = Math.max(...z)
  const e = z.map(v => Math.exp(v - top))
  const t = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / t)
}
