import { cell, takeRows, target, type Column, type Role, type Table } from './table'
import { uniqueName } from './names'
import { mean, present, quantile, rng, shuffled } from './stats'

/* ── 무작위로 나누기 ─────────────────────────────── */

/** 범주마다 고르게 k묶음으로 나눈다. 돌려주는 값은 행마다의 묶음 번호이다. */
export function folds(y: ArrayLike<number> | null, n: number, k: number, seed = 42) {
  const order = shuffled(n, seed)
  if (y) { const code = (i: number) => (Number.isNaN(y[i]) ? -1 : y[i]); order.sort((a, b) => code(a) - code(b)) }
  const fold = new Int32Array(n)
  order.forEach((r, i) => { fold[r] = i % k })
  return fold
}

/** 무작위 순서. y를 주면 어디서 잘라도 앞뒤의 범주 비율이 비슷해진다. */
export function splitOrder(y: ArrayLike<number> | null, n: number, seed = 11) {
  const order = shuffled(n, seed)
  if (!y) return order
  const total = new Map<number, number>(), seen = new Map<number, number>(), pos = new Float64Array(n)
  for (let i = 0; i < n; i++) total.set(y[i], (total.get(y[i]) ?? 0) + 1)
  for (const r of order) { const k = seen.get(y[r]) ?? 0; seen.set(y[r], k + 1); pos[r] = (k + 0.5) / total.get(y[r])! }
  return order.sort((a, b) => pos[a] - pos[b])
}

export interface SampleSettings { mode: 'pct' | 'size' | 'cv' | 'boot'; pct: number; size: number; replace: boolean; folds: number; unused: number; stratify: boolean; seed: number }

export function sample(t: Table, s: SampleSettings) {
  const y = target(t)
  const again = s.mode === 'boot' || (s.mode === 'size' && s.replace)
  const even = s.stratify && !again && y?.kind === 'cat' ? y.num : null
  let pick: number[]
  if (s.mode === 'cv') {
    const k = Math.min(s.folds, t.n)
    const f = folds(even, t.n, k, s.seed)
    const out = Math.min(s.unused, k) - 1
    pick = [...f.keys()].filter(i => f[i] !== out)
  } else if (again) {
    const r = rng(s.seed)
    pick = Array.from({ length: s.mode === 'boot' ? t.n : s.size }, () => Math.floor(r() * t.n))
  } else {
    const n = s.mode === 'pct' ? Math.round((t.n * s.pct) / 100) : Math.min(s.size, t.n)
    pick = splitOrder(even, t.n, s.seed).slice(0, n)
  }
  pick.sort((a, b) => a - b)
  const taken = new Set(pick)
  const rest: number[] = []
  for (let i = 0; i < t.n; i++) if (!taken.has(i)) rest.push(i)
  return { pick: takeRows(t, pick), rest: takeRows(t, rest), even: !!even }
}

/* ── 결측치 처리 ─────────────────────────────────── */

export type Fill = 'keep' | 'mean' | 'median' | 'mode' | 'value' | 'drop'
export const isEmpty = (c: Column, i: number) => (c.kind === 'text' ? c.text[i].trim() === '' : Number.isNaN(c.num[i]))
/** 따로 정하지 않은 열에 적용할 방법. 목표와 글자 열은 함부로 바꾸지 않는다. */
export const fillOf = (c: Column, s: { all: string; by: Record<string, string> }): Fill =>
  (s.by[c.name] ?? (c.role === 'target' || c.kind === 'text' ? 'keep' : s.all)) as Fill

export function impute(t: Table, s: { all: string; by: Record<string, string>; value: Record<string, string> }) {
  const drop = new Uint8Array(t.n)
  const info: { name: string; missing: number; fill: string }[] = []
  const cols = t.cols.map(c => {
    let missing = 0
    for (let i = 0; i < t.n; i++) if (isEmpty(c, i)) missing++
    const how = fillOf(c, s)
    const done = (fill: string, col = c) => { info.push({ name: c.name, missing, fill }); return col }
    if (!missing || how === 'keep') return done('')
    if (how === 'drop') { for (let i = 0; i < t.n; i++) if (isEmpty(c, i)) drop[i] = 1; return done('') }
    const typed = (s.value[c.name] ?? '').trim()
    if (c.kind === 'text') {
      if (how !== 'value' || !typed) return done('')
      return done(typed, { ...c, text: c.text.map(v => (v.trim() === '' ? typed : v)) })
    }
    const v = present(c.num)
    if (c.kind === 'num') {
      const x = how === 'value' ? (typed === '' ? NaN : Number(typed)) : !v.length ? NaN : how === 'mean' ? mean(v) : how === 'median' ? quantile(v.sort((a, b) => a - b), 0.5) : mostCommon(v)
      if (Number.isNaN(x)) return done('')
      return done(String(+x.toPrecision(6)), { ...c, num: c.num.map(u => (Number.isNaN(u) ? x : u)) })
    }
    // 범주에는 평균과 중앙값이 없으므로 가장 흔한 값을 쓴다.
    if (how === 'value' ? !typed : !v.length) return done('')
    const cats = how === 'value' && !c.cats.includes(typed) ? [...c.cats, typed] : c.cats
    const k = how === 'value' ? cats.indexOf(typed) : mostCommon(v)
    return done(cats[k], { ...c, cats, num: c.num.map(u => (Number.isNaN(u) ? k : u)) })
  })
  const keep: number[] = []
  for (let i = 0; i < t.n; i++) if (!drop[i]) keep.push(i)
  const out = { ...t, cols }
  return { table: keep.length < t.n ? takeRows(out, keep) : out, info, dropped: t.n - keep.length }
}
function mostCommon(v: number[]) {
  const n = new Map<number, number>()
  for (const x of v) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a))[0]
}

/* ── 데이터 합치기 ───────────────────────────────── */

/** 열 이름과 겹치지 않도록 행 번호는 빈 이름으로 나타낸다. */
export const ROW = ''
export type Pair = [string, string]
const LIMIT = 500_000

function keys(t: Table, names: string[]): (string | null)[] {
  const cols = names.map(n => (n === ROW ? null : t.cols.find(c => c.name === n)!))
  return Array.from({ length: t.n }, (_, i) => {
    const parts: string[] = []
    for (const c of cols) { const v = c ? cell(c, i).trim() : String(i + 1); if (v === '') return null; parts.push(v) }
    return JSON.stringify(parts)
  })
}

/** 이름이 같고 추가 데이터에서 값이 겹치지 않는 열을 기준으로 삼는다. 없으면 행 번호로 맞춘다. */
export function guessPair(a: Table, b: Table): Pair {
  for (const c of a.cols) {
    if (!b.cols.some(d => d.name === c.name)) continue
    const k = keys(b, [c.name])
    if (k.every(v => v !== null) && new Set(k).size === b.n) return [c.name, c.name]
  }
  return [ROW, ROW]
}

export function merge(a: Table, b: Table, mode: 'left' | 'inner' | 'outer', on: Pair[]) {
  const has = (t: Table, n: string) => n === ROW || t.cols.some(c => c.name === n)
  const lost = on.find(([x, y]) => !has(a, x) || !has(b, y))
  if (lost) throw new Error(`기준으로 삼은 열 "${has(a, lost[0]) ? lost[1] : lost[0]}"을 찾을 수 없습니다. 기준 열을 다시 골라 주세요.`)
  const pairs = on.length ? on : [guessPair(a, b)]
  const ka = keys(a, pairs.map(p => p[0])), kb = keys(b, pairs.map(p => p[1]))
  const at = new Map<string, number[]>()
  kb.forEach((k, i) => { if (k !== null) { const l = at.get(k); l ? l.push(i) : at.set(k, [i]) } })
  const L: number[] = [], R: number[] = []
  const used = new Set<number>()
  let matched = 0, many = 0
  ka.forEach((k, i) => {
    const hit = k === null ? undefined : at.get(k)
    if (hit) { matched++; if (hit.length > 1) many++ }
    if (!hit) { if (mode !== 'inner') { L.push(i); R.push(-1) } return }
    for (const j of mode === 'left' ? hit.slice(0, 1) : hit) { L.push(i); R.push(j); used.add(j) }
    if (L.length > LIMIT) throw new Error('같은 값이 너무 많아 합친 결과가 50만 행을 넘습니다. 기준 열을 더 추가해 주세요.')
  })
  const extra: number[] = []
  if (mode === 'outer') for (let j = 0; j < b.n; j++) if (!used.has(j)) extra.push(j)
  for (const j of extra) { L.push(-1); R.push(j) }
  const key = new Map(pairs.filter(p => p[0] !== ROW && p[1] !== ROW))
  const back = new Set(key.values())
  const cols = a.cols.map(c => {
    const other = key.get(c.name)
    return extra.length && other ? fillKey(take(c, L), b.cols.find(d => d.name === other)!, R, L) : take(c, L)
  })
  const taken = new Set(cols.map(c => c.name))
  const hasTarget = !!target(a)
  for (const c of b.cols) {
    if (back.has(c.name)) continue
    let name = c.name
    for (let i = 2; taken.has(name); i++) name = `${c.name} (${i})`
    taken.add(name)
    cols.push({ ...take(c, R), name, role: c.role === 'target' && hasTarget ? 'feature' : c.role })
  }
  // 왼쪽에 없던 행에는 겹치지 않는 새 번호를 붙인다.
  let next = a.ids.reduce((m, v) => Math.max(m, v), -1) + 1
  const ids = Int32Array.from(L, i => (i < 0 ? next++ : a.ids[i]))
  return { table: { name: a.name, n: L.length, cols, ids, root: extra.length ? undefined : a.root } as Table, pairs, matched, many, added: extra.length }
}

/** 여러 데이터를 아래로 쌓는다. 이름이 같은 열끼리 맞추고, 없는 열은 빈칸으로 둔다. */
export function stack(tables: Table[], columns: 'all' | 'both', source: boolean) {
  const n = tables.reduce((s, t) => s + t.n, 0)
  if (n > LIMIT) throw new Error('이어 붙인 결과가 50만 행을 넘습니다. 행을 줄여 주세요.')
  const names = [...new Set(tables.flatMap(t => t.cols.map(c => c.name)))]
  const partial = names.filter(x => tables.some(t => !t.cols.some(c => c.name === x)))
  const keep = columns === 'both' ? names.filter(x => !partial.includes(x)) : names
  if (!keep.length) throw new Error('이름이 같은 열이 하나도 없습니다. 열 이름을 맞추거나 "모든 열 남기기"를 골라 주세요.')
  const changed: string[] = []
  let aim = false
  const cols = keep.map((name): Column => {
    const parts = tables.map(t => t.cols.find(c => c.name === name))
    const has = parts.filter(c => !!c)
    // 목표는 하나만 둔다.
    const role = has[0].role === 'target' && aim ? 'feature' : has[0].role
    if (role === 'target') aim = true
    const kinds = new Set(has.map(c => c.kind))
    if (kinds.size === 1 && kinds.has('num')) {
      const num = new Float64Array(n).fill(NaN)
      let at = 0
      parts.forEach((c, i) => { if (c) num.set(c.num, at); at += tables[i].n })
      return { ...has[0], role, num }
    }
    const text = parts.flatMap((c, i) => Array.from({ length: tables[i].n }, (_, r) => (c ? cell(c, r) : '')))
    if (kinds.has('text')) { if (kinds.size > 1) changed.push(name); return { name, kind: 'text', role: role === 'target' ? 'meta' : role, num: new Float64Array(0), cats: [], text } }
    if (kinds.size > 1) changed.push(name)
    const cats = [...new Set([...has.flatMap(c => c.cats), ...(kinds.size > 1 ? text.filter(v => v !== '') : [])])]
    const at = new Map(cats.map((c, i) => [c, i]))
    return { name, kind: 'cat', role, num: Float64Array.from(text, v => at.get(v) ?? NaN), cats, text: [] }
  })
  if (source) {
    const seen = new Set<string>()
    const from = tables.map(t => { const x = uniqueName(t.name, seen); seen.add(x); return x })
    cols.push({ name: uniqueName('출처', new Set(keep)), kind: 'cat', role: 'meta', num: Float64Array.from(tables.flatMap((t, i) => new Array<number>(t.n).fill(i))), cats: from, text: [] })
  }
  return { table: { name: tables[0].name, n, cols, ids: Int32Array.from({ length: n }, (_, i) => i) } as Table, partial, changed, sizes: tables.map(t => t.n) }
}

function take(c: Column, rows: number[]): Column {
  return c.kind === 'text' ? { ...c, text: rows.map(i => (i < 0 ? '' : c.text[i])) } : { ...c, num: Float64Array.from(rows, i => (i < 0 ? NaN : c.num[i])) }
}
/** 추가 데이터에만 있던 행의 기준 값을 왼쪽 기준 열에 옮겨 적는다. */
function fillKey(c: Column, from: Column, R: number[], L: number[]): Column {
  const cats = [...c.cats]
  L.forEach((l, i) => {
    if (l >= 0) return
    const v = cell(from, R[i])
    if (c.kind === 'text') c.text[i] = v
    else if (v === '') c.num[i] = NaN
    else if (c.kind === 'num') c.num[i] = Number(v)
    else { let k = cats.indexOf(v); if (k < 0) k = cats.push(v) - 1; c.num[i] = k }
  })
  return { ...c, cats }
}

/* ── 그 밖의 변환 ────────────────────────────────── */

/** 거른 뒤 한 행도 남지 않은 범주를 목록에서 뺀다. */
export function dropUnused(t: Table): Table {
  return { ...t, cols: t.cols.map(c => {
    if (c.kind !== 'cat') return c
    const on = new Set(c.num)
    const left = c.cats.map((_, k) => k).filter(k => on.has(k))
    if (left.length === c.cats.length) return c
    const to = new Map(left.map((k, i) => [k, i]))
    return { ...c, cats: left.map(k => c.cats[k]), num: c.num.map(v => to.get(v) ?? NaN) }
  }) }
}

/** 값이 둘 다 있는 행만으로 구한 상관계수. */
export function correlations(t: Table, method: 'pearson' | 'spearman') {
  const cols = t.cols.filter(c => c.kind === 'num')
  const r = cols.map(() => new Array<number>(cols.length).fill(1))
  for (let a = 0; a < cols.length; a++) for (let b = 0; b < a; b++) {
    let x: number[] = [], y: number[] = []
    for (let i = 0; i < t.n; i++) { const u = cols[a].num[i], v = cols[b].num[i]; if (!Number.isNaN(u) && !Number.isNaN(v)) { x.push(u); y.push(v) } }
    if (method === 'spearman') { x = ranks(x); y = ranks(y) }
    r[a][b] = r[b][a] = pearson(x, y)
  }
  return { names: cols.map(c => c.name), r }
}
function pearson(x: number[], y: number[]) {
  const mx = mean(x), my = mean(y)
  let xy = 0, xx = 0, yy = 0
  for (let i = 0; i < x.length; i++) { const a = x[i] - mx, b = y[i] - my; xy += a * b; xx += a * a; yy += b * b }
  return xx > 1e-20 && yy > 1e-20 ? Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))) : NaN
}
/** 값이 같으면 순위의 평균을 준다. */
function ranks(v: number[]) {
  const o = [...v.keys()].sort((a, b) => v[a] - v[b])
  const out = new Array<number>(v.length)
  for (let i = 0; i < o.length;) {
    let j = i
    while (j < o.length && v[o[j]] === v[o[i]]) j++
    for (let k = i; k < j; k++) out[o[k]] = (i + j + 1) / 2
    i = j
  }
  return out
}

/** 짝지은 두 열만 특성으로 남긴다. 나머지는 지우지 않고 메타로 둔다. */
export function focusPair(t: Table, pair: string[]): Table {
  return { ...t, cols: t.cols.map(c => {
    const role: Role = pair.includes(c.name) ? 'feature' : c.role === 'target' && c.kind === 'cat' ? 'target' : 'meta'
    return role === c.role ? c : { ...c, role }
  }) }
}
export const plainTable = (name: string, cols: Column[]): Table => {
  const n = cols[0].kind === 'text' ? cols[0].text.length : cols[0].num.length
  return { name, n, cols, ids: Int32Array.from({ length: n }, (_, i) => i) }
}
export const textCol = (name: string, text: string[]): Column => ({ name, kind: 'text', role: 'meta', num: new Float64Array(0), cats: [], text })
