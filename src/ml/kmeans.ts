import { rng, shuffled } from '../core/stats'
import type { Table } from '../core/table'
import { encode, fitEncoder } from './encode'

export interface KMeansSettings { auto: boolean; k: number; from: number; to: number; init: 'plus' | 'random'; runs: number; iters: number; scale: boolean }
export interface KMeansResult {
  k: number
  label: Float64Array
  sizes: number[]
  /** 원래 단위로 되돌린 군집 중심. 범주는 "열=값"의 비율이다. */
  centers: number[][]
  names: string[]
  scores: { k: number; silhouette: number; inertia: number }[]
  sampled: boolean
}
const SILHOUETTE_ROWS = 2000

export function kmeans(t: Table, s: KMeansSettings): KMeansResult {
  const e = fitEncoder(t, s.scale)
  const X = encode(e, t)
  const p = e.names.length
  const lo = s.auto ? Math.min(s.from, s.to) : s.k, hi = s.auto ? Math.max(s.from, s.to) : s.k
  if (t.n <= lo) throw new Error(`${lo}개로 묶으려면 행이 ${lo + 1}개 이상 필요합니다.`)
  const fits = []
  for (let k = lo; k <= Math.min(hi, t.n - 1); k++) fits.push({ k, ...fit(X, t.n, p, k, s) })
  const rows = t.n > SILHOUETTE_ROWS ? shuffled(t.n, 5).slice(0, SILHOUETTE_ROWS) : Array.from({ length: t.n }, (_, i) => i)
  const sil = silhouettes(X, p, rows, fits.map(f => ({ k: f.k, label: f.label })))
  const best = fits.reduce((a, _, i) => ((sil[i] || -1) > (sil[a] || -1) ? i : a), 0)
  const f = fits[best]
  // 큰 묶음부터 번호를 붙인다.
  const size = new Array<number>(f.k).fill(0)
  for (const c of f.label) size[c]++
  const order = size.map((_, c) => c).sort((a, b) => size[b] - size[a] || a - b)
  const to = new Map(order.map((c, i) => [c, i]))
  const back: [number, number][] = e.parts.flatMap(q => (q.kind === 'num' ? [[s.scale ? q.mean : 0, s.scale ? q.sd : 1] as [number, number]] : q.cats.map(() => [0, 1] as [number, number])))
  return {
    k: f.k, label: Float64Array.from(f.label, c => to.get(c)!), sizes: order.map(c => size[c]), names: e.names,
    centers: order.map(c => back.map(([m, d], j) => m + d * f.C[c * p + j])),
    scores: fits.map((x, i) => ({ k: x.k, silhouette: sil[i], inertia: x.inertia })), sampled: rows.length < t.n,
  }
}

function fit(X: Float64Array, n: number, p: number, k: number, s: KMeansSettings) {
  let best: { label: Int32Array; C: Float64Array; inertia: number } | null = null
  for (let run = 0; run < Math.max(1, s.runs); run++) {
    const r = lloyd(X, n, p, k, s.init === 'plus' ? plus(X, n, p, k, run) : pickRows(X, n, p, k, run), s.iters)
    if (!best || r.inertia < best.inertia - 1e-12) best = r
  }
  return best!
}
const pickRows = (X: Float64Array, n: number, p: number, k: number, seed: number) => {
  const C = new Float64Array(k * p)
  shuffled(n, seed + 1).slice(0, k).forEach((r, c) => C.set(X.subarray(r * p, (r + 1) * p), c * p))
  return C
}
const gap = (X: Float64Array, a: number, C: Float64Array, b: number, p: number) => { let d = 0; for (let j = 0; j < p; j++) { const e = X[a + j] - C[b + j]; d += e * e } return d }

/** k-means++: 이미 고른 중심에서 먼 점일수록 다음 중심으로 뽑힐 확률이 높다. */
function plus(X: Float64Array, n: number, p: number, k: number, seed: number) {
  const r = rng(seed + 1)
  const C = new Float64Array(k * p)
  const d = new Float64Array(n).fill(Infinity)
  let at = Math.floor(r() * n)
  for (let c = 0; c < k; c++) {
    C.set(X.subarray(at * p, (at + 1) * p), c * p)
    let sum = 0
    for (let i = 0; i < n; i++) { d[i] = Math.min(d[i], gap(X, i * p, C, c * p, p)); sum += d[i] }
    let u = r() * sum
    at = n - 1
    for (let i = 0; i < n; i++) { u -= d[i]; if (u < 0) { at = i; break } }
  }
  return C
}

function lloyd(X: Float64Array, n: number, p: number, k: number, C: Float64Array, iters: number) {
  const label = new Int32Array(n).fill(-1)
  const far = new Float64Array(n)
  let inertia = 0, still = false
  // 중심이 거의 움직이지 않으면 멈춘다. 기준은 scikit-learn과 같이 평균 분산의 1만분의 1이다.
  let spread = 0
  for (let j = 0; j < p; j++) { let m = 0, q = 0; for (let i = 0; i < n; i++) { const v = X[i * p + j]; m += v; q += v * v } spread += q / n - (m / n) ** 2 }
  const tol = 1e-4 * spread / p
  for (let it = 0; it <= iters; it++) {
    let moved = false
    inertia = 0
    for (let i = 0; i < n; i++) {
      let b = 0, bd = Infinity
      for (let c = 0; c < k; c++) { const d = gap(X, i * p, C, c * p, p); if (d < bd) { bd = d; b = c } }
      if (label[i] !== b) { label[i] = b; moved = true }
      far[i] = bd
      inertia += bd
    }
    if (!moved || still || it === iters) break
    const was = C.slice()
    const size = new Int32Array(k)
    C.fill(0)
    for (let i = 0; i < n; i++) { const c = label[i]; size[c]++; for (let j = 0; j < p; j++) C[c * p + j] += X[i * p + j] }
    for (let c = 0; c < k; c++) {
      if (size[c]) for (let j = 0; j < p; j++) C[c * p + j] /= size[c]
      else {
        // 비어 버린 묶음은 중심에서 가장 먼 점에서 다시 시작한다.
        let w = 0
        for (let i = 1; i < n; i++) if (far[i] > far[w]) w = i
        far[w] = 0
        C.set(X.subarray(w * p, (w + 1) * p), c * p)
      }
    }
    still = gap(C, 0, was, 0, k * p) <= tol
  }
  return { label, C, inertia }
}

/** 여러 결과의 평균 실루엣을 한 번의 거리 계산으로 함께 구한다. */
export const silhouettes = (X: Float64Array, p: number, rows: number[], fits: { k: number; label: ArrayLike<number> }[]): number[] => silhouetteRows(X, p, rows, fits).map(v => v.reduce((a, b) => a + b, 0) / rows.length)
/** 행마다의 실루엣. 혼자뿐인 묶음은 0이다. */
export function silhouetteRows(X: Float64Array, p: number, rows: number[], fits: { k: number; label: ArrayLike<number> }[]): Float64Array[] {
  const n = rows.length
  const sums = fits.map(f => new Float64Array(n * f.k))
  const sizes = fits.map(f => { const s = new Int32Array(f.k); for (const r of rows) s[f.label[r]]++; return s })
  for (let a = 0; a < n; a++) for (let b = 0; b < a; b++) {
    const d = Math.sqrt(gap(X, rows[a] * p, X, rows[b] * p, p))
    fits.forEach((f, q) => { sums[q][a * f.k + f.label[rows[b]]] += d; sums[q][b * f.k + f.label[rows[a]]] += d })
  }
  return fits.map((f, q) => {
    const out = new Float64Array(n)
    for (let a = 0; a < n; a++) {
      const own = f.label[rows[a]]
      if (sizes[q][own] < 2) continue
      const inner = sums[q][a * f.k + own] / (sizes[q][own] - 1)
      let outer = Infinity
      for (let c = 0; c < f.k; c++) if (c !== own && sizes[q][c]) outer = Math.min(outer, sums[q][a * f.k + c] / sizes[q][c])
      if (outer < Infinity && Math.max(inner, outer) > 0) out[a] = (outer - inner) / Math.max(inner, outer)
    }
    return out
  })
}
