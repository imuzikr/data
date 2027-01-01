import { mean, present, sd } from '../core/stats'
import { features, type Table } from '../core/table'

export interface PcaResult {
  names: string[]
  /** 주성분마다 [특성별 무게…]. 가장 큰 무게가 양수가 되도록 방향을 맞춘다. */
  loadings: number[][]
  /** 전체 퍼짐 가운데 주성분이 차지하는 몫 */
  ratio: number[]
  scores: Float64Array[]
  skipped: string[]
}

export function pca(t: Table, scale: boolean): PcaResult {
  const all = features(t)
  const cols = all.filter(c => c.kind === 'num').map(c => {
    const v = present(c.num)
    const m = v.length ? mean(v) : 0
    return { c, m, s: v.length ? sd(v, m) * Math.sqrt(v.length / t.n) : 0 }
  }).filter(q => q.s > 1e-12)
  if (cols.length < 2) throw new Error('주성분 분석에는 값이 서로 다른 숫자 특성이 두 개 이상 필요합니다.')
  if (t.n < 2) throw new Error('행이 두 개 이상 필요합니다.')
  const p = cols.length
  // 빈칸은 평균으로 채운 것과 같다.
  const Z = cols.map(({ c, m, s }) => c.num.map(v => (Number.isNaN(v) ? 0 : (v - m) / (scale ? s : 1))))
  const S = Z.map((a, i) => Z.map((b, j) => { if (j > i) return 0; let q = 0; for (let r = 0; r < t.n; r++) q += a[r] * b[r]; return q / t.n }))
  for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) S[j][i] = S[i][j]
  const { values, vectors } = jacobi(S)
  const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a])
  const total = values.reduce((a, b) => a + Math.max(0, b), 0)
  const loadings = order.map(k => {
    const w = vectors.map(r => r[k])
    const big = w.reduce((a, b) => (Math.abs(b) > Math.abs(a) + 1e-9 ? b : a), 0)
    return big < 0 ? w.map(v => -v) : w
  })
  return {
    names: cols.map(q => q.c.name), loadings, ratio: order.map(k => Math.max(0, values[k]) / total),
    scores: loadings.map(w => Float64Array.from({ length: t.n }, (_, r) => w.reduce((s, v, j) => s + v * Z[j][r], 0))),
    skipped: all.filter(c => !cols.some(q => q.c === c)).map(c => c.name),
  }
}

/** 대칭 행렬의 고윳값과 고유벡터(야코비 회전). vectors[행][번호] */
function jacobi(A0: number[][]) {
  const n = A0.length
  const A = A0.map(r => r.slice())
  const V = A.map((_, i) => A.map((_, j) => +(i === j)))
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0, on = 0
    for (let i = 0; i < n; i++) { on += A[i][i] ** 2; for (let j = 0; j < i; j++) off += A[i][j] ** 2 }
    if (off <= 1e-24 * on) break
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (Math.abs(A[i][j]) < 1e-300) continue
      const h = (A[j][j] - A[i][i]) / (2 * A[i][j])
      const t = (h >= 0 ? 1 : -1) / (Math.abs(h) + Math.sqrt(h * h + 1))
      const c = 1 / Math.sqrt(t * t + 1), s = t * c
      for (let k = 0; k < n; k++) { const a = A[k][i], b = A[k][j]; A[k][i] = c * a - s * b; A[k][j] = s * a + c * b }
      for (let k = 0; k < n; k++) { const a = A[i][k], b = A[j][k]; A[i][k] = c * a - s * b; A[j][k] = s * a + c * b }
      for (let k = 0; k < n; k++) { const a = V[k][i], b = V[k][j]; V[k][i] = c * a - s * b; V[k][j] = s * a + c * b }
    }
  }
  return { values: A.map((r, i) => r[i]), vectors: V }
}
