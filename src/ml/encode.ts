import { features, target, type Column, type Table } from '../core/table'
import { mean, present, sd } from '../core/stats'

/** 학습 때 정한 규칙을 기억해 두었다가 새 데이터에도 똑같이 적용한다. */
export interface Encoder {
  parts: { name: string; kind: 'num' | 'cat'; cats: string[]; fill: number; mean: number; sd: number }[]
  /** 부호화 뒤 열 이름. 범주는 "열=값"으로 풀린다. */
  names: string[]
  scale: boolean
}

export function fitEncoder(t: Table, scale: boolean): Encoder {
  const parts: Encoder['parts'] = []
  const names: string[] = []
  for (const c of features(t)) {
    const v = present(c.num)
    if (!v.length) continue
    if (c.kind === 'num') {
      const m = mean(v)
      // 결측을 평균으로 채운 뒤의 표준편차를 쓴다.
      const s = sd(v, m) * Math.sqrt(v.length / t.n)
      parts.push({ name: c.name, kind: 'num', cats: [], fill: m, mean: m, sd: s > 1e-12 ? s : 1 })
      names.push(c.name)
    } else {
      const count = c.cats.map(() => 0)
      for (const x of v) count[x]++
      parts.push({ name: c.name, kind: 'cat', cats: c.cats, fill: count.indexOf(Math.max(...count)), mean: 0, sd: 1 })
      for (const k of c.cats) names.push(`${c.name}=${k}`)
    }
  }
  if (!parts.length) throw new Error('학습에 쓸 특성이 없습니다. [열 선택]에서 특성을 한 개 이상 지정하세요.')
  return { parts, names, scale }
}

/** 행 우선으로 펼친 n × p 행렬. */
export function encode(e: Encoder, t: Table): Float64Array {
  const p = e.names.length
  const X = new Float64Array(t.n * p)
  let j = 0
  for (const part of e.parts) {
    const c = t.cols.find(c => c.name === part.name && c.kind === part.kind)
    if (part.kind === 'num') {
      for (let i = 0; i < t.n; i++) {
        let v = c ? c.num[i] : NaN
        if (Number.isNaN(v)) v = part.fill
        X[i * p + j] = e.scale ? (v - part.mean) / part.sd : v
      }
      j++
    } else {
      const map = c?.cats.map(k => part.cats.indexOf(k)) ?? []
      for (let i = 0; i < t.n; i++) {
        const v = c ? c.num[i] : NaN
        const k = Number.isNaN(v) || map[v] < 0 ? part.fill : map[v]
        X[i * p + j + k] = 1
      }
      j += part.cats.length
    }
  }
  return X
}

export interface TargetInfo { name: string; kind: 'num' | 'cat'; cats: string[]; /** 범주마다 학습한 행이 있었는지 */ learned?: boolean[] }

export function needTarget(t: Table): Column {
  const y = target(t)
  if (!y) throw new Error('맞힐 목표가 없습니다. [파일]이나 [열 선택]에서 열 하나를 "목표"로 지정하세요.')
  return y
}
export const learnedOf = (cats: string[], y: ArrayLike<number>) => { const s = new Set(Array.from(y)); return cats.map((_, k) => s.has(k)) }
export const knownRows = (y: Column) => {
  const r: number[] = []
  for (let i = 0; i < y.num.length; i++) if (!Number.isNaN(y.num[i])) r.push(i)
  return r
}
