import { rng, shuffled } from '../core/stats'

export type Activation = 'relu' | 'tanh' | 'logistic'
export interface NeuralSettings { layers: number; units: number; act: Activation; alpha: number; epochs: number }
export interface NeuralFit {
  sizes: number[]
  act: Activation
  /** 층마다 (앞 층 + 편향) × 다음 층. 줄마다 [편향, 앞 층의 무게…] */
  W: Float64Array[]
  loss: number[]
  y: [number, number]
}
const BATCH = 32, RATE = 0.01
/** 행이 많을 때 크롬북에서도 몇 초 안에 끝나도록 모두 합쳐 이만큼의 행만 본다. */
export const NEURAL_BUDGET = 400_000
export const epochLimit = (epochs: number, n: number) => Math.max(5, Math.min(epochs, Math.ceil(NEURAL_BUDGET / n)))

const squash = (a: Activation, v: number) => (a === 'relu' ? (v > 0 ? v : 0) : a === 'tanh' ? Math.tanh(v) : 1 / (1 + Math.exp(-v)))
/** 켜진 정도 h에서의 기울기 */
const slope = (a: Activation, h: number) => (a === 'relu' ? +(h > 0) : a === 'tanh' ? 1 - h * h : h * (1 - h))

/** 마지막 층은 분류면 확률, 회귀면 표준화한 값이다. */
export function forward(f: Pick<NeuralFit, 'sizes' | 'act' | 'W'>, X: Float64Array, o: number, K: number, H: Float64Array[]) {
  const L = f.W.length
  for (let j = 0; j < f.sizes[0]; j++) H[0][j] = X[o + j]
  for (let l = 0; l < L; l++) {
    const a = H[l], b = H[l + 1], W = f.W[l], q = f.sizes[l] + 1
    for (let u = 0; u < b.length; u++) {
      const r = u * q
      let s = W[r]
      for (let j = 0; j < a.length; j++) s += W[r + 1 + j] * a[j]
      b[u] = l < L - 1 ? squash(f.act, s) : s
    }
  }
  const z = H[L]
  if (K) {
    const top = Math.max(...z)
    let t = 0
    for (let k = 0; k < K; k++) t += z[k] = Math.exp(z[k] - top)
    for (let k = 0; k < K; k++) z[k] /= t
  }
  return z
}
export const room = (sizes: number[]) => sizes.map(n => new Float64Array(n))

/** 한 행의 손실을 돌려주고 기울기를 g에 더한다. */
export function backward(f: Pick<NeuralFit, 'sizes' | 'act' | 'W'>, X: Float64Array, o: number, t: number, K: number, H: Float64Array[], D: Float64Array[], g: Float64Array[]) {
  const L = f.W.length
  const z = forward(f, X, o, K, H)
  for (let k = 0; k < z.length; k++) D[L][k] = K ? z[k] - +(k === t) : z[0] - t
  const loss = K ? -Math.log(Math.max(z[t], 1e-300)) : 0.5 * (z[0] - t) ** 2
  for (let l = L - 1; l >= 0; l--) {
    const a = H[l], d = D[l + 1], q = a.length + 1
    if (l) D[l].fill(0)
    for (let u = 0; u < d.length; u++) {
      const e = d[u], r = u * q
      if (!e) continue
      g[l][r] += e
      for (let j = 0; j < a.length; j++) g[l][r + 1 + j] += e * a[j]
      if (l) for (let j = 0; j < a.length; j++) D[l][j] += e * f.W[l][r + 1 + j]
    }
    if (l) for (let j = 0; j < a.length; j++) D[l][j] *= slope(f.act, a[j])
  }
  return loss
}

export function fitNeural(X: Float64Array, y0: Float64Array, p: number, K: number, s: NeuralSettings): NeuralFit {
  const n = y0.length
  const my = K ? 0 : y0.reduce((a, b) => a + b, 0) / n
  const sd = K ? 1 : Math.sqrt(y0.reduce((a, b) => a + (b - my) ** 2, 0) / n) || 1
  const y = y0.map(v => (v - my) / sd)
  const sizes = [p, ...new Array<number>(s.layers).fill(s.units), K || 1]
  const r = rng(42)
  const W = sizes.slice(1).map((b, l) => {
    const a = sizes[l], top = Math.sqrt((s.act === 'logistic' ? 2 : 6) / (a + b))
    return Float64Array.from({ length: b * (a + 1) }, () => (2 * r() - 1) * top)
  })
  const f = { sizes, act: s.act, W }
  const H = room(sizes), D = room(sizes)
  const g = W.map(w => new Float64Array(w.length)), m = W.map(w => new Float64Array(w.length)), v = W.map(w => new Float64Array(w.length))
  const loss: number[] = []
  let step = 0, best = Infinity, still = 0
  let keep = W.map(w => w.slice())
  for (let e = 0; e < epochLimit(s.epochs, n); e++) {
    const order = shuffled(n, 100 + e)
    let sum = 0
    for (let a = 0; a < n; a += BATCH) {
      const b = Math.min(n, a + BATCH)
      for (const x of g) x.fill(0)
      for (let i = a; i < b; i++) sum += backward(f, X, order[i] * p, y[order[i]], K, H, D, g)
      step++
      const c1 = 1 - 0.9 ** step, c2 = 1 - 0.999 ** step
      for (let l = 0; l < W.length; l++) {
        const w = W[l], q = sizes[l] + 1
        for (let j = 0; j < w.length; j++) {
          // 편향에는 규제를 걸지 않는다.
          const d = (g[l][j] + (j % q ? s.alpha * w[j] : 0)) / (b - a)
          m[l][j] = 0.9 * m[l][j] + 0.1 * d
          v[l][j] = 0.999 * v[l][j] + 0.001 * d * d
          w[j] -= (RATE * (m[l][j] / c1)) / (Math.sqrt(v[l][j] / c2) + 1e-8)
        }
      }
    }
    loss.push(sum / n)
    // 열 번 이어서 나아지지 않으면 멈춘다.
    if (sum / n < best - 1e-4) still = 0; else if (++still >= 10) { if (sum / n < best) keep = W.map(w => w.slice()); break }
    if (sum / n < best) { best = sum / n; keep = W.map(w => w.slice()) }
  }
  return { ...f, W: keep, loss, y: [my, sd] }
}
