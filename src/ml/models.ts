import { takeRows, type Table } from '../core/table'
import { encode, fitEncoder, knownRows, needTarget, type Encoder, type TargetInfo } from './encode'

export type Learner =
  | { algo: 'tree'; name: string; maxDepth: number; minLeaf: number; minSplit: number; majority: number }
  | { algo: 'knn'; name: string; k: number; metric: 'euclidean' | 'manhattan' | 'chebyshev'; weights: 'uniform' | 'distance'; scale?: boolean }
  | { algo: 'logistic'; name: string; C: number }
  | { algo: 'linear'; name: string; alpha: number; reg?: '' | 'none' | 'l2' | 'l1' }

export interface TreeNode {
  n: number
  /** 분류: 범주별 개수, 회귀: [평균, 분산] */
  dist: number[]
  feature?: number
  threshold?: number
  left?: TreeNode
  right?: TreeNode
}

interface Base { name: string; encoder: Encoder; target: TargetInfo; trainedOn: number }
export type Model = Base & (
  | { algo: 'tree'; root: TreeNode; leaves: number; depth: number }
  | { algo: 'knn'; X: Float64Array; y: Float64Array; k: number; metric: string; weights: string }
  | { algo: 'logistic'; W: number[][] }
  | { algo: 'linear'; coef: number[]; intercept: number; r2: number }
)

/** 분류면 확률까지, 회귀면 값만 채운다. */
export interface Prediction { value: Float64Array; proba: Float64Array[] }

export function train(l: Learner, data: Table): Model {
  const ty = needTarget(data)
  if (l.algo === 'logistic' && ty.kind !== 'cat') throw new Error(`로지스틱 회귀는 범주를 맞힙니다. 목표 "${ty.name}"의 값은 숫자이므로 선형 회귀나 결정 트리를 써 보세요.`)
  if (l.algo === 'linear' && ty.kind !== 'num') throw new Error(`선형 회귀는 숫자를 맞힙니다. 목표 "${ty.name}"의 값은 범주이므로 로지스틱 회귀나 결정 트리를 써 보세요.`)
  const t = takeRows(data, knownRows(ty))
  if (t.n < 2) throw new Error('목표 값이 있는 행이 두 개 이상 필요합니다.')
  const y = needTarget(t).num
  if (ty.kind === 'cat' && new Set(y).size < 2) throw new Error(`목표 "${ty.name}"에 범주가 한 종류뿐이라 학습할 수 없습니다.`)
  const encoder = fitEncoder(t, (l.algo === 'knn' && l.scale !== false) || l.algo === 'logistic')
  const X = encode(encoder, t)
  const p = encoder.names.length
  const info: TargetInfo = { name: ty.name, kind: ty.kind as 'num' | 'cat', cats: ty.cats }
  const base = { name: l.name, encoder, target: info, trainedOn: t.n }
  switch (l.algo) {
    case 'tree': return { ...base, algo: 'tree', ...growTree(X, y, p, ty.kind === 'cat' ? ty.cats.length : 0, l) }
    case 'knn': return { ...base, algo: 'knn', X, y, k: Math.min(l.k, t.n), metric: l.metric, weights: l.weights }
    case 'logistic': return { ...base, algo: 'logistic', W: fitLogistic(X, y, p, ty.cats.length, l.C) }
    case 'linear': return { ...base, algo: 'linear', ...fitLinear(X, y, p, l.reg === 'none' ? 0 : l.alpha, l.reg === 'l1') }
  }
}

export function predict(m: Model, t: Table): Prediction {
  const X = encode(m.encoder, t)
  const p = m.encoder.names.length
  const K = m.target.kind === 'cat' ? m.target.cats.length : 0
  const value = new Float64Array(t.n)
  const proba = Array.from({ length: K }, () => new Float64Array(t.n))
  const put = (i: number, dist: number[]) => {
    let best = 0
    for (let k = 0; k < K; k++) { proba[k][i] = dist[k]; if (dist[k] > dist[best]) best = k }
    value[i] = best
  }
  for (let i = 0; i < t.n; i++) {
    const o = i * p
    if (m.algo === 'tree') {
      let nd = m.root
      while (nd.left) nd = X[o + nd.feature!] <= nd.threshold! ? nd.left : nd.right!
      if (K) put(i, nd.dist.map(c => c / nd.n))
      else value[i] = nd.dist[0]
    } else if (m.algo === 'linear') {
      let s = m.intercept
      for (let j = 0; j < p; j++) s += m.coef[j] * X[o + j]
      value[i] = s
    } else if (m.algo === 'logistic') put(i, softmax(m.W, X, o, p))
    else {
      const near = nearest(m, X, o, p)
      const w = near.map(e => (m.weights === 'distance' ? (near[0].d === 0 ? +(e.d === 0) : 1 / e.d) : 1))
      const total = w.reduce((a, b) => a + b, 0)
      if (K) {
        const dist = new Array<number>(K).fill(0)
        near.forEach((e, a) => { dist[m.y[e.i]] += w[a] / total })
        put(i, dist)
      } else value[i] = near.reduce((s, e, a) => s + m.y[e.i] * w[a], 0) / total
    }
  }
  return { value, proba }
}

/* ── 결정 트리(CART) ─────────────────────────────── */

function growTree(X: Float64Array, y: Float64Array, p: number, K: number, l: Extract<Learner, { algo: 'tree' }>) {
  let leaves = 0
  let depth = 0
  const minLeaf = Math.max(1, l.minLeaf)
  const summary = (rows: Int32Array): number[] => {
    if (K) { const c = new Array<number>(K).fill(0); for (const r of rows) c[y[r]]++; return c }
    let s = 0, q = 0
    for (const r of rows) s += y[r]
    const m = s / rows.length
    for (const r of rows) q += (y[r] - m) ** 2
    return [m, q / rows.length]
  }
  const grow = (rows: Int32Array, d: number): TreeNode => {
    const n = rows.length
    const dist = summary(rows)
    const node: TreeNode = { n, dist }
    depth = Math.max(depth, d)
    const pure = K ? Math.max(...dist) === n || Math.max(...dist) / n > l.majority / 100 : dist[1] < 1e-12
    if (pure || d >= l.maxDepth || n < l.minSplit || n < 2 * minLeaf) { leaves++; return node }
    const best = split(rows, dist)
    if (!best) { leaves++; return node }
    const L: number[] = [], R: number[] = []
    for (const r of rows) (X[r * p + best.f] <= best.t ? L : R).push(r)
    node.feature = best.f
    node.threshold = best.t
    node.left = grow(Int32Array.from(L), d + 1)
    node.right = grow(Int32Array.from(R), d + 1)
    return node
  }
  // 나눈 뒤 양쪽의 (제곱합 / 개수)가 가장 커지는 곳을 찾는다. 지니 불순도, 분산 감소와 같은 기준이다.
  const split = (rows: Int32Array, dist: number[]) => {
    const n = rows.length
    const parent = K ? dist.reduce((s, c) => s + c * c, 0) / n : dist[0] ** 2 * n
    let best: { f: number; t: number } | null = null
    let gain = parent + 1e-9 * Math.max(1, Math.abs(parent))
    const order = new Int32Array(n)
    for (let f = 0; f < p; f++) {
      order.set(rows)
      order.sort((a, b) => X[a * p + f] - X[b * p + f])
      const left = new Float64Array(K || 1)
      const right = K ? Float64Array.from(dist) : Float64Array.of(dist[0] * n)
      for (let i = 0; i < n - 1; i++) {
        const r = order[i]
        if (K) { left[y[r]]++; right[y[r]]-- } else { left[0] += y[r]; right[0] -= y[r] }
        const a = X[r * p + f], b = X[order[i + 1] * p + f]
        const nl = i + 1, nr = n - nl
        if (b - a <= 1e-12 || nl < minLeaf || nr < minLeaf) continue
        let sl = 0, sr = 0
        for (let k = 0; k < left.length; k++) { sl += left[k] * left[k]; sr += right[k] * right[k] }
        const g = sl / nl + sr / nr
        if (g > gain) { gain = g; best = { f, t: (a + b) / 2 } }
      }
    }
    return best
  }
  const root = grow(Int32Array.from({ length: y.length }, (_, i) => i), 0)
  return { root, leaves, depth }
}

/* ── k-최근접 이웃 ───────────────────────────────── */

function nearest(m: Extract<Model, { algo: 'knn' }>, Q: Float64Array, o: number, p: number) {
  const n = m.y.length
  const heap: { i: number; d: number }[] = []
  for (let i = 0; i < n; i++) {
    let d = 0
    const b = i * p
    if (m.metric === 'manhattan') for (let j = 0; j < p; j++) d += Math.abs(m.X[b + j] - Q[o + j])
    else if (m.metric === 'chebyshev') for (let j = 0; j < p; j++) d = Math.max(d, Math.abs(m.X[b + j] - Q[o + j]))
    else for (let j = 0; j < p; j++) { const e = m.X[b + j] - Q[o + j]; d += e * e }
    if (heap.length === m.k && d >= heap[m.k - 1].d) continue
    let a = heap.length
    while (a > 0 && heap[a - 1].d > d) a--
    heap.splice(a, 0, { i, d })
    if (heap.length > m.k) heap.pop()
  }
  if (m.metric === 'euclidean') for (const e of heap) e.d = Math.sqrt(e.d)
  return heap
}

/* ── 로지스틱 회귀(L2) ───────────────────────────── */

/** W의 각 줄은 [절편, 계수…]. 범주가 둘이면 두 번째 범주의 줄만 학습하고 첫 줄은 0이다. */
function softmax(W: number[][], X: Float64Array, o: number, p: number): number[] {
  const z = W.map(w => { let s = w[0]; for (let j = 0; j < p; j++) s += w[j + 1] * X[o + j]; return s })
  const m = Math.max(...z)
  const e = z.map(v => Math.exp(v - m))
  const t = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / t)
}

function fitLogistic(X: Float64Array, y: Float64Array, p: number, K: number, C: number): number[][] {
  const n = y.length
  const free = K === 2 ? 1 : K
  const q = p + 1
  const unpack = (w: Float64Array) => {
    const W = Array.from({ length: free }, (_, k) => Array.from(w.subarray(k * q, (k + 1) * q)))
    return K === 2 ? [new Array<number>(q).fill(0), ...W] : W
  }
  const f = (w: Float64Array, g: Float64Array) => {
    const W = unpack(w)
    let loss = 0
    g.fill(0)
    for (let i = 0; i < n; i++) {
      const pr = softmax(W, X, i * p, p)
      loss -= Math.log(Math.max(pr[y[i]], 1e-300))
      for (let k = 0; k < free; k++) {
        const c = K === 2 ? 1 : k
        const e = pr[c] - +(y[i] === c)
        g[k * q] += e
        for (let j = 0; j < p; j++) g[k * q + j + 1] += e * X[i * p + j]
      }
    }
    loss *= C
    for (let a = 0; a < g.length; a++) {
      g[a] *= C
      if (a % q) { loss += 0.5 * w[a] * w[a]; g[a] += w[a] }
    }
    return loss
  }
  return unpack(lbfgs(f, new Float64Array(free * q)))
}

function lbfgs(f: (x: Float64Array, g: Float64Array) => number, x: Float64Array, maxIter = 500): Float64Array {
  const n = x.length
  const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s }
  let g = new Float64Array(n)
  let fx = f(x, g)
  const S: Float64Array[] = [], Y: Float64Array[] = []
  const g0 = Math.sqrt(dot(g, g))
  for (let it = 0; it < maxIter; it++) {
    if (Math.sqrt(dot(g, g)) <= 1e-7 * Math.max(1, g0)) break
    const d = g.slice()
    const al: number[] = []
    for (let i = S.length - 1; i >= 0; i--) {
      al[i] = dot(S[i], d) / dot(S[i], Y[i])
      for (let j = 0; j < n; j++) d[j] -= al[i] * Y[i][j]
    }
    const m = S.length - 1
    const h = m >= 0 ? dot(S[m], Y[m]) / dot(Y[m], Y[m]) : 1 / Math.max(1, g0)
    for (let j = 0; j < n; j++) d[j] *= h
    for (let i = 0; i < S.length; i++) {
      const b = dot(Y[i], d) / dot(S[i], Y[i])
      for (let j = 0; j < n; j++) d[j] += (al[i] - b) * S[i][j]
    }
    const slope = -dot(g, d)
    let step = 1
    let nx = x, ng = g, nf = fx
    for (let tries = 0; tries < 40; tries++, step /= 2) {
      nx = x.map((v, j) => v - step * d[j])
      ng = new Float64Array(n)
      nf = f(nx, ng)
      if (nf <= fx + 1e-4 * step * slope) break
    }
    if (!(nf < fx)) break
    const s = nx.map((v, j) => v - x[j]), yv = ng.map((v, j) => v - g[j])
    if (dot(s, yv) > 1e-14) { S.push(s); Y.push(yv); if (S.length > 10) { S.shift(); Y.shift() } }
    const done = fx - nf < 1e-13 * Math.max(1, Math.abs(fx))
    x = nx; g = ng; fx = nf
    if (done) break
  }
  return x
}

/* ── 선형 회귀(최소제곱, 선택적으로 L2나 L1) ───────────── */

function fitLinear(X: Float64Array, y: Float64Array, p: number, alpha: number, lasso = false) {
  const n = y.length
  const mx = new Float64Array(p)
  let my = 0
  for (let i = 0; i < n; i++) { my += y[i] / n; for (let j = 0; j < p; j++) mx[j] += X[i * p + j] / n }
  const sx = new Float64Array(p)
  for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) sx[j] += (X[i * p + j] - mx[j]) ** 2
  // 단위가 다른 열을 함께 풀 때 오차가 커지지 않도록 크기를 맞춰 푼 뒤 되돌린다.
  const sc = sx.map(v => (v > 1e-12 ? Math.sqrt(v) : 1))
  const A = Array.from({ length: p }, () => new Float64Array(p))
  const b = new Float64Array(p)
  const r = new Float64Array(p)
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < p; j++) r[j] = (X[i * p + j] - mx[j]) / sc[j]
    for (let j = 0; j < p; j++) { b[j] += r[j] * (y[i] - my); for (let k = 0; k <= j; k++) A[j][k] += r[j] * r[k] }
  }
  for (let j = 0; j < p; j++) for (let k = 0; k < j; k++) A[k][j] = A[j][k]
  let z: Float64Array
  if (lasso && alpha > 0) z = descend(A, b, sc.map(v => (n * alpha) / v))
  else { for (let j = 0; j < p; j++) A[j][j] += alpha / sc[j] ** 2 + 1e-10; z = cholesky(A, b) }
  const coef = Array.from(z, (v, j) => v / sc[j])
  let intercept = my
  coef.forEach((c, j) => { intercept -= c * mx[j] })
  let sse = 0, sst = 0
  for (let i = 0; i < n; i++) {
    let e = intercept
    for (let j = 0; j < p; j++) e += coef[j] * X[i * p + j]
    sse += (y[i] - e) ** 2
    sst += (y[i] - my) ** 2
  }
  return { coef, intercept, r2: sst > 0 ? 1 - sse / sst : 0 }
}

/** L1 규제: 계수를 하나씩 풀며 벌점보다 약한 것은 0으로 만든다(좌표 하강법). */
function descend(A: Float64Array[], b: Float64Array, pen: Float64Array) {
  const p = b.length
  const w = new Float64Array(p)
  const scale = Math.max(1e-12, ...b.map(Math.abs))
  for (let it = 0; it < 20_000; it++) {
    let moved = 0
    for (let j = 0; j < p; j++) {
      if (A[j][j] < 1e-12) continue
      let g = b[j]
      for (let k = 0; k < p; k++) if (k !== j) g -= A[j][k] * w[k]
      const v = (Math.sign(g) * Math.max(0, Math.abs(g) - pen[j])) / A[j][j]
      moved = Math.max(moved, Math.abs(v - w[j]))
      w[j] = v
    }
    if (moved < 1e-11 * scale) break
  }
  return w
}

function cholesky(A: Float64Array[], b: Float64Array) {
  const n = b.length
  const L = A.map(() => new Float64Array(n))
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j]
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]
    L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-14)) : s / L[j][j]
  }
  const z = new Float64Array(n)
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i] }
  for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * z[k]; z[i] = s / L[i][i] }
  return z
}
