export const present = (v: ArrayLike<number>) => Array.from(v).filter(x => !Number.isNaN(x))
export const mean = (v: ArrayLike<number>) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s / v.length }
export function sd(v: ArrayLike<number>, m = mean(v)) {
  let s = 0
  for (let i = 0; i < v.length; i++) s += (v[i] - m) ** 2
  return Math.sqrt(s / v.length)
}
/** 정렬된 배열의 분위수(선형 보간). */
export function quantile(sorted: number[], q: number) {
  const p = (sorted.length - 1) * q
  const lo = Math.floor(p)
  return sorted[lo] + (p - lo) * ((sorted[lo + 1] ?? sorted[lo]) - sorted[lo])
}
export function extent(v: ArrayLike<number>): [number, number] {
  let a = Infinity, b = -Infinity
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (x < a) a = x; if (x > b) b = x }
  return a <= b ? [a, b] : [0, 1]
}
/** 1, 2, 5 배수로 떨어지는 눈금. */
export function ticks(lo: number, hi: number, count = 6): number[] {
  if (!(hi > lo)) return [lo]
  const raw = (hi - lo) / count
  const p = 10 ** Math.floor(Math.log10(raw))
  const step = p * [1, 2, 5, 10].find(m => m * p >= raw)!
  const out: number[] = []
  for (let k = Math.ceil(lo / step - 1e-9); k * step <= hi + step * 1e-9; k++) out.push(+(k * step).toPrecision(12))
  return out
}
export function linreg(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y)
  let sxy = 0, sxx = 0, syy = 0
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b }
  const slope = sxy / sxx
  return { slope, intercept: my - slope * mx, r: sxy / Math.sqrt(sxx * syy) }
}
/** 씨앗이 같으면 항상 같은 순서가 나오는 난수(mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function shuffled(n: number, seed: number) {
  const r = rng(seed)
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
