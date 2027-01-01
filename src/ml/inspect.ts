import { mean, sd, shuffled } from '../core/stats'
import { takeRows, type Column, type Table } from '../core/table'
import { regScores } from './evaluate'
import { predict, type Model } from './models'

/** 모델이 아는 범주 번호로 바꾼 정답. 모르는 범주는 -1, 정답 열이 없으면 null. */
export function actualOf(m: Model, t: Table): Float64Array | null {
  const y = t.cols.find(c => c.name === m.target.name && c.kind === m.target.kind)
  return y ? (m.target.kind === 'cat' ? y.num.map(v => (Number.isNaN(v) ? NaN : m.target.cats.indexOf(y.cats[v]))) : y.num) : null
}

const ROWS = 1000
export interface Importance { base: number; list: { name: string; drop: number; sd: number }[]; used: number }
/** 특성 하나의 값을 행끼리 뒤섞었을 때 점수(정확도나 R²)가 얼마나 떨어지는지 잰다. */
export function importance(m: Model, data: Table, repeats: number): Importance {
  const all = actualOf(m, data)
  if (!all) throw new Error(`점수를 매기려면 데이터에 모델의 목표 "${m.target.name}" 열이 있어야 합니다.`)
  let rows = Array.from({ length: data.n }, (_, i) => i).filter(i => (m.target.kind === 'cat' ? all[i] >= 0 : !Number.isNaN(all[i])))
  if (rows.length < 2) throw new Error('정답이 있는 행이 두 개 이상 필요합니다.')
  if (rows.length > ROWS) rows = shuffled(rows.length, 9).slice(0, ROWS).map(i => rows[i])
  const t = takeRows(data, rows)
  const y = Float64Array.from(rows, i => all[i])
  const score = (x: Table) => { const v = predict(m, x).value; return m.target.kind === 'cat' ? v.reduce((s, p, i) => s + +(p === y[i]), 0) / y.length : regScores(y, v).r2 }
  const base = score(t)
  const list = m.encoder.parts.filter(p => t.cols.some(c => c.name === p.name && c.kind === p.kind)).map((p, j) => {
    const drops = Array.from({ length: repeats }, (_, r) => {
      const o = shuffled(t.n, 1000 * (j + 1) + r)
      return base - score({ ...t, cols: t.cols.map((c): Column => (c.name === p.name ? { ...c, num: Float64Array.from(o, i => c.num[i]) } : c)) })
    })
    return { name: p.name, drop: mean(drops), sd: sd(drops) }
  })
  return { base, list: list.sort((a, b) => b.drop - a.drop), used: rows.length }
}

/** 기준 확률을 높은 쪽에서 낮은 쪽으로 옮기며 얻는 점들. [거짓 경보율, 찾아낸 비율, 기준] */
export function rocCurve(actual: Float64Array, score: Float64Array, k: number): [number, number, number][] {
  const order = Array.from(score.keys()).sort((a, b) => score[b] - score[a])
  const P = actual.reduce((s, v) => s + +(v === k), 0), N = actual.length - P
  const out: [number, number, number][] = [[0, 0, Infinity]]
  let tp = 0, fp = 0
  for (let i = 0; i < order.length;) {
    const at = score[order[i]]
    for (; i < order.length && score[order[i]] === at; i++) actual[order[i]] === k ? tp++ : fp++
    out.push([N ? fp / N : 0, P ? tp / P : 0, at])
  }
  return out
}
