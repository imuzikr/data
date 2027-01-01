import { josa, type Table } from '../core/table'
import type { Encoder, TargetInfo } from './encode'

/** 채점에 쓸 수 있는 행과 그렇지 않은 행 */
export interface Cover {
  total: number
  used: number
  /** 정답 칸이 비어 있는 행 */
  blank: number
  /** 학습할 때 한 번도 나오지 않은 정답 */
  unseen: { name: string; n: number }[]
}

/** 정답을 모델이 아는 범주 번호로 바꾼다. 빈 칸은 NaN, 배운 적 없는 범주는 -1. 정답 열이 없거나 자료형이 다르면 null. */
export function answersOf(target: TargetInfo, t: Table): { actual: Float64Array; cover: Cover } | null {
  const y = t.cols.find(c => c.name === target.name && c.kind === target.kind)
  if (!y) return null
  const to = y.cats.map(c => { const k = target.cats.indexOf(c); return k >= 0 && target.learned?.[k] !== false ? k : -1 })
  const actual = y.kind === 'cat' ? y.num.map(v => (Number.isNaN(v) ? NaN : to[v])) : y.num
  const unseen = new Map<string, number>()
  let blank = 0, used = 0
  for (let i = 0; i < t.n; i++) {
    if (Number.isNaN(actual[i])) blank++
    else if (y.kind === 'cat' && actual[i] < 0) { const c = y.cats[y.num[i]]; unseen.set(c, (unseen.get(c) ?? 0) + 1) }
    else used++
  }
  return { actual, cover: { total: t.n, used, blank, unseen: [...unseen].map(([name, n]) => ({ name, n })) } }
}

/** 사용자가 빼고 평가하겠다고 고르지 않은 새 범주가 있는가 */
export const doubtful = (c: Cover, partial: string[] = []) => c.unseen.some(u => !partial.includes(u.name))
/** 일부 행만 채점했을 때 요약 뒤에 붙이는 말 */
export const partly = (c: Cover) => (c.used < c.total ? ` · ${c.total.toLocaleString()}행 중 ${c.used.toLocaleString()}행` : '')
export const unseenRows = (c: Cover) => c.unseen.reduce((a, u) => a + u.n, 0)
/** 채점할 행이 하나도 없는 까닭. 있으면 빈 글자다. */
export function nothing(c: Cover): string {
  if (c.used) return ''
  const names = c.unseen.map(u => u.name).join(', ')
  return !c.unseen.length ? '정답이 모두 비어 있어 점수를 낼 수 없습니다. 정답이 적힌 데이터를 이어 주세요.'
    : `정답 ${josa(names, '이', '가')} 학습 데이터에 없어서 채점할 수 있는 행이 없습니다. 학습 데이터와 시험 데이터의 정답을 확인해 주세요.`
}

const KIND = { num: '숫자', cat: '범주', text: '글자' } as const
export interface Lost { name: string; kind: 'num' | 'cat'; /** 이름은 같은데 자료형이 다를 때의 자료형 */ got?: 'num' | 'cat' | 'text' }
export interface Columns { lost: Lost[]; /** 값이 들어 있는 채로 찾은 열의 수 */ found: number }

/** 학습에 쓴 열을 이름과 자료형으로 찾는다. 순서는 달라도 되고, 모두 빈 열은 자료형을 따지지 않는다. */
export function findColumns(e: Encoder, t: Table): Columns {
  const lost: Lost[] = []
  let found = 0
  for (const { name, kind } of e.parts) {
    const c = t.cols.find(c => c.name === name)
    const empty = !!c && (c.kind === 'text' ? c.text.every(v => !v) : c.num.every(v => Number.isNaN(v)))
    if (!c) lost.push({ name, kind })
    else if (c.kind !== kind && !empty) lost.push({ name, kind, got: c.kind })
    else if (!empty) found++
  }
  return { lost, found }
}

/** 학습에 쓴 열이 없어 예측을 멈췄다는 오류. 화면에서 까닭을 자세히 보여 줄 수 있게 열 정보를 함께 담는다. */
export class ColumnError extends Error {
  constructor(public columns: Columns) { super(sayLost(columns)) }
}
export function sayLost({ lost }: Columns): string {
  const gone = lost.filter(l => !l.got), turned = lost.filter(l => l.got)
  const list = (l: Lost[]) => l.slice(0, 4).map(x => `‘${x.name}’`).join(', ') + (l.length > 4 ? ` 등 ${l.length}개` : '')
  return [
    gone.length && `학습에 사용한 ${gone.every(l => l.kind === gone[0].kind) ? KIND[gone[0].kind] + ' ' : ''}열 ${list(gone)}${gone.length > 4 ? '를' : josa(gone[Math.min(3, gone.length - 1)].name, '을', '를').slice(-1)} 찾지 못했어요.`,
    ...turned.slice(0, 3).map(l => `‘${l.name}’ 열은 학습할 때 ${KIND[l.kind]}였는데 지금은 ${KIND[l.got!]}예요.`),
  ].filter(Boolean).join(' ')
}
export function needColumns(e: Encoder, t: Table, fill: string[] = []) {
  const c = findColumns(e, t)
  if (c.lost.length && (!c.found || c.lost.some(l => !fill.includes(l.name)))) throw new ColumnError(c)
}

/** 학습할 때 없던 특성 값. 가장 흔한 값으로 바꾸어 예측하므로 알려 준다. */
export function strangers(e: Encoder, t: Table): { col: string; values: string[]; rows: number }[] {
  return e.parts.flatMap(p => {
    const c = p.kind === 'cat' ? t.cols.find(c => c.name === p.name && c.kind === 'cat') : undefined
    if (!c) return []
    const n = c.cats.map(() => 0)
    for (const v of c.num) if (!Number.isNaN(v) && !p.cats.includes(c.cats[v])) n[v]++
    const values = c.cats.filter((_, k) => n[k])
    return values.length ? [{ col: p.name, values, rows: n.reduce((a, b) => a + b, 0) }] : []
  })
}
