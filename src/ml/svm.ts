import { folds } from '../core/ops'
import { shuffled } from '../core/stats'

export interface SvmSettings { kernel: 'linear' | 'rbf' | 'poly'; C: number; /** 0이면 자동 */ gamma: number; degree: number; eps: number }
export interface Kernel { kind: SvmSettings['kernel']; gamma: number; degree: number }
/** 서포트 벡터의 줄 번호(sv의 몇 번째 줄인지)와 무게. a는 확률로 바꿀 때 쓰는 기울기다. */
export interface Machine { rows: Int32Array; w: Float64Array; rho: number; a: number }
export interface SvmFit {
  kernel: Kernel
  /** 경계를 정하는 데 쓰인 행만 모은 행렬 */
  sv: Float64Array
  /** 범주 쌍(0-1, 0-2, …, 1-2, …)마다 하나, 회귀면 하나 */
  machines: Machine[]
  supports: number[]
  /** 회귀에서 목표의 평균과 표준편차 */
  y: [number, number]
  used: number
}

/** 행끼리의 비교가 행 수의 제곱으로 늘어나므로 이보다 많으면 골고루 뽑아 학습한다. */
export const SVM_ROWS = 3000

const k = (q: Kernel, A: Float64Array, a: number, B: Float64Array, b: number, p: number) => {
  let s = 0
  if (q.kind === 'rbf') { for (let j = 0; j < p; j++) { const d = A[a + j] - B[b + j]; s += d * d } return Math.exp(-q.gamma * s) }
  for (let j = 0; j < p; j++) s += A[a + j] * B[b + j]
  return q.kind === 'linear' ? s : (q.gamma * s + 1) ** q.degree
}

export function fitSvm(X0: Float64Array, y0: Float64Array, p: number, K: number, s: SvmSettings): SvmFit {
  let X = X0, y = y0
  if (y.length > SVM_ROWS) {
    const some = shuffled(y.length, 7).slice(0, SVM_ROWS).sort((a, b) => a - b)
    X = new Float64Array(SVM_ROWS * p)
    some.forEach((r, i) => X.set(X0.subarray(r * p, (r + 1) * p), i * p))
    y = Float64Array.from(some, r => y0[r])
  }
  const n = y.length
  let m = 0, v = 0
  for (const x of X) m += x / X.length
  for (const x of X) v += (x - m) ** 2 / X.length
  // 자동은 scikit-learn의 'scale'과 같다.
  const kernel: Kernel = { kind: s.kernel, gamma: s.gamma > 0 ? s.gamma : 1 / (p * (v || 1)), degree: s.degree }
  const G = new Float32Array(n * n)
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) G[i * n + j] = G[j * n + i] = k(kernel, X, i * p, X, j * p, p)
  const at = (a: number, b: number) => G[a * n + b]

  const raw: { rows: number[]; w: number[]; rho: number; a: number }[] = []
  let scale: [number, number] = [0, 1]
  if (K) {
    for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) {
      const rows: number[] = []
      for (let i = 0; i < n; i++) if (y[i] === a || y[i] === b) rows.push(i)
      const sign = rows.map(r => (y[r] === a ? 1 : -1))
      if (!sign.includes(1) || !sign.includes(-1)) { raw.push({ rows: [], w: [], rho: sign.includes(1) ? -1 : sign.length ? 1 : 0, a: 1 }); continue }
      const f = classify(at, rows, sign, s.C)
      raw.push({ ...f, a: calibrate(at, rows, sign, s.C) })
    }
  } else {
    const my = y.reduce((q, x) => q + x, 0) / n
    const sd = Math.sqrt(y.reduce((q, x) => q + (x - my) ** 2, 0) / n) || 1
    scale = [my, sd]
    // 위아래로 벗어난 정도를 따로 두므로 변수가 2n개다.
    const z = Array.from(y, x => (x - my) / sd)
    const r = solve(2 * n, (i, j) => at(i % n, j % n), Float64Array.from({ length: 2 * n }, (_, i) => (i < n ? s.eps - z[i] : s.eps + z[i - n])), Array.from({ length: 2 * n }, (_, i) => (i < n ? 1 : -1)), s.C)
    const rows: number[] = [], w: number[] = []
    for (let i = 0; i < n; i++) { const c = r.alpha[i] - r.alpha[i + n]; if (Math.abs(c) > 1e-12) { rows.push(i); w.push(c) } }
    raw.push({ rows, w, rho: r.rho, a: 1 })
  }
  const keep = [...new Set(raw.flatMap(r => r.rows))].sort((a, b) => a - b)
  const to = new Map(keep.map((r, i) => [r, i]))
  const sv = new Float64Array(keep.length * p)
  keep.forEach((r, i) => sv.set(X.subarray(r * p, (r + 1) * p), i * p))
  const supports = K ? new Array<number>(K).fill(0) : [keep.length]
  if (K) for (const r of keep) supports[y[r]]++
  return { kernel, sv, machines: raw.map(r => ({ rows: Int32Array.from(r.rows, x => to.get(x)!), w: Float64Array.from(r.w), rho: r.rho, a: r.a })), supports, y: scale, used: n }
}

/** 범주 쌍마다의 점수. 0보다 크면 앞 범주 쪽이다. 회귀면 표준화한 예측값 하나. */
export function decide(f: SvmFit, X: Float64Array, o: number, p: number): number[] {
  const n = f.sv.length / p
  const row = new Float64Array(n)
  for (let i = 0; i < n; i++) row[i] = k(f.kernel, f.sv, i * p, X, o, p)
  return f.machines.map(m => { let s = -m.rho; for (let i = 0; i < m.rows.length; i++) s += m.w[i] * row[m.rows[i]]; return s })
}

export function svmProba(f: SvmFit, d: number[], K: number): number[] {
  const R = Array.from({ length: K }, () => new Array<number>(K).fill(0))
  let i = 0
  for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) {
    const q = Math.min(1 - 1e-7, Math.max(1e-7, 1 / (1 + Math.exp(-f.machines[i].a * d[i]))))
    R[a][b] = q; R[b][a] = 1 - q; i++
  }
  return K === 2 ? [R[0][1], R[1][0]] : couple(R)
}

/** 둘씩 견준 확률을 전체 확률로 합친다(Wu, Lin, Weng의 방법). */
function couple(R: number[][]): number[] {
  const K = R.length
  const Q = R.map((_, t) => R.map((_, j) => (t === j ? R.reduce((s, r, i) => (i === t ? s : s + r[t] ** 2), 0) : -R[j][t] * R[t][j])))
  const p = new Array<number>(K).fill(1 / K)
  for (let it = 0; it < Math.max(100, K); it++) {
    const q = Q.map(r => r.reduce((s, v, j) => s + v * p[j], 0))
    let e = p.reduce((s, v, j) => s + v * q[j], 0)
    if (Math.max(...q.map(v => Math.abs(v - e))) < 0.0005 / K) break
    for (let t = 0; t < K; t++) {
      const d = (e - q[t]) / Q[t][t]
      p[t] += d
      e = (e + d * (d * Q[t][t] + 2 * q[t])) / (1 + d) ** 2
      for (let j = 0; j < K; j++) { q[j] = (q[j] + d * Q[t][j]) / (1 + d); p[j] /= 1 + d }
    }
  }
  return p
}

type At = (a: number, b: number) => number
function classify(at: At, rows: number[], sign: number[], C: number) {
  const r = solve(rows.length, (i, j) => at(rows[i], rows[j]), new Float64Array(rows.length).fill(-1), sign, C)
  const keep = rows.map((_, i) => i).filter(i => r.alpha[i] > 1e-12)
  return { rows: keep.map(i => rows[i]), w: keep.map(i => r.alpha[i] * sign[i]), rho: r.rho }
}

/**
 * 점수를 확률로 바꾸는 기울기. 학습에 쓰지 않은 행의 점수로 맞춘다.
 * 경계(점수 0)가 늘 50%가 되도록 기울기만 정해서, 확률이 높은 쪽과 예측한 답이 어긋나지 않는다.
 */
function calibrate(at: At, rows: number[], sign: number[], C: number): number {
  const fold = folds(Float64Array.from(sign, v => +(v > 0)), rows.length, 3, 3)
  const score = new Float64Array(rows.length)
  for (let f = 0; f < 3; f++) {
    const fit = rows.map((_, i) => i).filter(i => fold[i] !== f)
    const s = fit.map(i => sign[i])
    if (!s.includes(1) || !s.includes(-1)) continue
    const m = classify(at, fit.map(i => rows[i]), s, C)
    for (let i = 0; i < rows.length; i++) if (fold[i] === f) { let v = -m.rho; for (let j = 0; j < m.rows.length; j++) v += m.w[j] * at(m.rows[j], rows[i]); score[i] = v }
  }
  const pos = sign.filter(v => v > 0).length, neg = sign.length - pos
  const hi = (pos + 1) / (pos + 2), lo = 1 / (neg + 2)
  let a = 1
  for (let it = 0; it < 50; it++) {
    let g = 1e-3 * (a - 1), h = 1e-3
    for (let i = 0; i < score.length; i++) { const q = 1 / (1 + Math.exp(-a * score[i])); g += (q - (sign[i] > 0 ? hi : lo)) * score[i]; h += q * (1 - q) * score[i] ** 2 }
    const d = Math.max(-2, Math.min(2, g / h))
    a = Math.max(0.05, Math.min(50, a - d))
    if (Math.abs(d) < 1e-6) break
  }
  return a
}

/** min ½αᵀQα + qᵀα, yᵀα = 0, 0 ≤ α ≤ C 를 둘씩 고쳐 가며 푼다(SMO, LIBSVM과 같은 고르기). */
function solve(n: number, at: At, q: Float64Array, y: number[], C: number) {
  const alpha = new Float64Array(n)
  const G = q.slice()
  const D = Float64Array.from({ length: n }, (_, i) => at(i, i))
  const up = (i: number) => (y[i] > 0 ? alpha[i] < C : alpha[i] > 0)
  const down = (i: number) => (y[i] > 0 ? alpha[i] > 0 : alpha[i] < C)
  for (let it = 0; it < Math.max(1e5, 100 * n); it++) {
    let i = -1, top = -Infinity
    for (let t = 0; t < n; t++) if (up(t) && -y[t] * G[t] > top) { top = -y[t] * G[t]; i = t }
    if (i < 0) break
    let j = -1, low = Infinity, gain = 0
    for (let t = 0; t < n; t++) {
      if (!down(t)) continue
      const v = -y[t] * G[t]
      if (v < low) low = v
      const b = top - v
      if (b <= 0) continue
      const a = Math.max(1e-12, D[i] + D[t] - 2 * at(i, t))
      if ((b * b) / a > gain) { gain = (b * b) / a; j = t }
    }
    if (j < 0 || top - low < 1e-3) break
    // α_i는 y_i 방향으로, α_j는 −y_j 방향으로 같은 만큼 움직인다.
    let d = (top + y[j] * G[j]) / Math.max(1e-12, D[i] + D[j] - 2 * at(i, j))
    d = Math.min(d, y[i] > 0 ? C - alpha[i] : alpha[i], y[j] > 0 ? alpha[j] : C - alpha[j])
    const snap = (v: number) => (v < 1e-12 * C ? 0 : v > C * (1 - 1e-12) ? C : v)
    alpha[i] = snap(alpha[i] + y[i] * d)
    alpha[j] = snap(alpha[j] - y[j] * d)
    for (let t = 0; t < n; t++) G[t] += y[t] * d * (at(t, i) - at(t, j))
  }
  let sum = 0, free = 0, hi = Infinity, lo = -Infinity
  for (let i = 0; i < n; i++) {
    const v = y[i] * G[i]
    if (alpha[i] > 0 && alpha[i] < C) { sum += v; free++ }
    else if (up(i)) hi = Math.min(hi, v)
    else lo = Math.max(lo, v)
  }
  return { alpha, rho: free ? sum / free : Number.isFinite(hi + lo) ? (hi + lo) / 2 : Number.isFinite(hi) ? hi : lo }
}
