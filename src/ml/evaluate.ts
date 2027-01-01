import { takeRows, type Table } from '../core/table'
import { folds, splitOrder } from '../core/ops'
import { mean } from '../core/stats'
import { knownRows, needTarget, type TargetInfo } from './encode'
import { predict, train, type Learner } from './models'

export type Scheme = 'cv' | 'loo' | 'split' | 'train' | 'test'

export interface EvalResult {
  target: TargetInfo
  /** 평가에 쓴 행. actual, predicted와 순서가 같다. */
  data: Table
  actual: Float64Array
  runs: { name: string; predicted: Float64Array; proba: Float64Array[]; scores: Record<string, number>; /** 범주 하나만 맞는 쪽으로 보았을 때의 점수 */ by?: Record<string, number>[]; error?: string }[]
}

export function evaluate(learners: Learner[], data: Table, test: Table | undefined, o: { scheme: Scheme; folds: number; trainPct: number; repeats?: number; stratify?: boolean }): EvalResult {
  const y = needTarget(data)
  const t = takeRows(data, knownRows(y))
  const yt = needTarget(t)
  const target: TargetInfo = { name: y.name, kind: y.kind as 'num' | 'cat', cats: y.cats }
  const all = Array.from({ length: t.n }, (_, i) => i)
  const even = yt.kind === 'cat' && o.stratify !== false ? yt.num : null
  let evalTable = t
  let plan: { fit: number[]; score: number[] }[]
  if (o.scheme === 'test') {
    if (!test) throw new Error('시험 데이터로 평가하려면 두 번째 데이터를 연결하고, 연결선을 눌러 "시험 데이터"로 바꾸세요.')
    const ty = test.cols.find(c => c.name === y.name && c.kind === y.kind)
    if (!ty) throw new Error(`시험 데이터에 목표 "${y.name}" 열이 없습니다.`)
    // 범주 번호를 학습 데이터 기준으로 맞춘다.
    const aligned = y.kind === 'cat'
      ? { ...ty, role: 'target' as const, cats: y.cats, num: ty.num.map(v => { const k = Number.isNaN(v) ? -1 : y.cats.indexOf(ty.cats[v]); return k < 0 ? NaN : k }) }
      : { ...ty, role: 'target' as const }
    const tt = { ...test, cols: test.cols.map(c => (c === ty ? aligned : c.role === 'target' ? { ...c, role: 'meta' as const } : c)) }
    evalTable = takeRows(tt, knownRows(aligned))
    plan = [{ fit: all, score: Array.from({ length: evalTable.n }, (_, i) => i) }]
  } else if (o.scheme === 'train') plan = [{ fit: all, score: all }]
  else if (o.scheme === 'cv' || o.scheme === 'loo') {
    if (o.scheme === 'loo' && t.n > 1000) throw new Error('하나씩 빼고 시험하기는 모델을 행 수만큼 학습해야 해서 1,000행까지만 됩니다. 교차 검증을 써 보세요.')
    const k = o.scheme === 'loo' ? t.n : Math.min(o.folds, t.n)
    const fold = folds(even, t.n, k)
    plan = Array.from({ length: k }, (_, f) => ({ fit: all.filter(i => fold[i] !== f), score: all.filter(i => fold[i] === f) }))
  } else {
    const nTrain = Math.min(t.n - 1, Math.max(1, Math.round((t.n * o.trainPct) / 100)))
    plan = Array.from({ length: o.repeats ?? 1 }, (_, r) => {
      const rank = splitOrder(even, t.n, 11 + r)
      return { fit: rank.slice(0, nTrain), score: rank.slice(nTrain) }
    })
  }
  const rows = plan.flatMap(p => p.score)
  const scored = takeRows(evalTable, rows)
  const actual = needTarget(scored).num
  const K = target.kind === 'cat' ? target.cats.length : 0
  const runs = learners.map(l => {
    const predicted = new Float64Array(rows.length)
    const proba = Array.from({ length: K }, () => new Float64Array(rows.length))
    try {
      let at = 0
      for (const { fit, score } of plan) {
        const r = predict(train(l, takeRows(t, fit)), takeRows(evalTable, score))
        predicted.set(r.value, at)
        r.proba.forEach((v, k) => proba[k].set(v, at))
        at += score.length
      }
      return { name: l.name, predicted, proba, scores: K ? classScores(actual, predicted, proba) : regScores(actual, predicted), by: K ? proba.map((v, k) => oneScores(actual, predicted, v, k)) : undefined }
    } catch (e) {
      return { name: l.name, predicted, proba, scores: {}, error: (e as Error).message }
    }
  })
  return { target, data: scored, actual, runs }
}

export function confusion(actual: Float64Array, predicted: Float64Array, K: number) {
  const m = Array.from({ length: K }, () => new Array<number>(K).fill(0))
  for (let i = 0; i < actual.length; i++) m[actual[i]][predicted[i]]++
  return m
}

/** 정밀도, 재현율, F1, AUC는 범주별 값을 실제 개수로 가중 평균한다. */
export function classScores(actual: Float64Array, predicted: Float64Array, proba: Float64Array[]): Record<string, number> {
  const K = proba.length
  const n = actual.length
  const m = confusion(actual, predicted, K)
  let correct = 0, prec = 0, rec = 0, f1 = 0, auc = 0, aucW = 0
  const row = m.map(r => r.reduce((a, b) => a + b, 0))
  const col = m.map((_, k) => m.reduce((a, r) => a + r[k], 0))
  for (let k = 0; k < K; k++) {
    const tp = m[k][k]
    correct += tp
    const p = col[k] ? tp / col[k] : 0
    const r = row[k] ? tp / row[k] : 0
    prec += p * row[k] / n
    rec += r * row[k] / n
    f1 += (p + r ? (2 * p * r) / (p + r) : 0) * row[k] / n
    if (row[k] && row[k] < n) { auc += rocAuc(actual, proba[k], k) * row[k]; aucW += row[k] }
  }
  const tt = row.reduce((s, a, k) => s + a * col[k], 0)
  const den = Math.sqrt((n * n - col.reduce((s, c) => s + c * c, 0)) * (n * n - row.reduce((s, c) => s + c * c, 0)))
  return { auc: aucW ? auc / aucW : NaN, ca: correct / n, f1, precision: prec, recall: rec, mcc: den ? (correct * n - tt) / den : 0 }
}

/** 범주 k인지 아닌지만 따졌을 때의 점수. */
export function oneScores(actual: Float64Array, predicted: Float64Array, proba: Float64Array, k: number): Record<string, number> {
  let tp = 0, fp = 0, fn = 0, tn = 0
  for (let i = 0; i < actual.length; i++) { const a = actual[i] === k, p = predicted[i] === k; a ? (p ? tp++ : fn++) : p ? fp++ : tn++ }
  const precision = tp + fp ? tp / (tp + fp) : 0, recall = tp + fn ? tp / (tp + fn) : 0
  const den = Math.sqrt((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn))
  return { auc: tp + fn && fp + tn ? rocAuc(actual, proba, k) : NaN, ca: (tp + tn) / actual.length, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, precision, recall, mcc: den ? (tp * tn - fp * fn) / den : 0 }
}

function rocAuc(actual: Float64Array, score: Float64Array, k: number) {
  const order = Array.from(score.keys()).sort((a, b) => score[a] - score[b])
  let ranks = 0, pos = 0
  for (let i = 0; i < order.length;) {
    let j = i
    while (j < order.length && score[order[j]] === score[order[i]]) j++
    for (let a = i; a < j; a++) if (actual[order[a]] === k) { ranks += (i + j + 1) / 2; pos++ }
    i = j
  }
  return (ranks - (pos * (pos + 1)) / 2) / (pos * (actual.length - pos))
}

export function regScores(actual: Float64Array, predicted: Float64Array): Record<string, number> {
  const m = mean(actual)
  let se = 0, ae = 0, st = 0
  for (let i = 0; i < actual.length; i++) { const e = actual[i] - predicted[i]; se += e * e; ae += Math.abs(e); st += (actual[i] - m) ** 2 }
  const n = actual.length
  return { mse: se / n, rmse: Math.sqrt(se / n), mae: ae / n, r2: st ? 1 - se / st : 0 }
}
