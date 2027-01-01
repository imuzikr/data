import { cell, catCol, numCol, type Column, type Table } from './table'

type Val = number | string | boolean | null
type Node = (i: number) => Val
interface Fn { args: [number, number]; run: (...a: number[]) => number }
const whole = (v: number, d = 0) => { const k = 10 ** d; return Math.sign(v) * Math.round(Math.abs(v) * k + 1e-9) / k }
const FN: Record<string, Fn> = {
  sqrt: { args: [1, 1], run: Math.sqrt }, abs: { args: [1, 1], run: Math.abs }, round: { args: [1, 2], run: whole }, floor: { args: [1, 1], run: Math.floor }, ceil: { args: [1, 1], run: Math.ceil },
  log: { args: [1, 1], run: Math.log }, log10: { args: [1, 1], run: Math.log10 }, exp: { args: [1, 1], run: Math.exp }, sin: { args: [1, 1], run: Math.sin }, cos: { args: [1, 1], run: Math.cos }, tan: { args: [1, 1], run: Math.tan },
  min: { args: [1, 99], run: Math.min }, max: { args: [1, 99], run: Math.max }, mean: { args: [1, 99], run: (...a) => a.reduce((x, y) => x + y, 0) / a.length },
}
const ALIAS: Record<string, string> = { 제곱근: 'sqrt', 절댓값: 'abs', 반올림: 'round', 내림: 'floor', 올림: 'ceil', 로그: 'log10', 최솟값: 'min', 최댓값: 'max', 평균: 'mean', 만약: 'if' }

/** 식에 모르는 이름이 있을 때. 그 이름으로 슬라이더를 만들 수 있게 알려 준다. */
export class Unknown extends Error { constructor(public word: string, text: string) { super(text) } }

/** 식을 읽어 행마다 값을 내는 함수로 바꾼다. 코드를 실행하지 않고 정해진 셈만 한다. vars의 값은 계산할 때마다 새로 읽는다. */
export function parseFormula(src: string, t: Table, vars: Record<string, number> = {}): Node {
  let p = 0
  const names = t.cols.map(c => c.name).sort((a, b) => b.length - a.length)
  const skip = () => { while (/\s/.test(src[p] ?? '')) p++ }
  const eat = (...list: string[]) => { skip(); const f = list.find(x => src.startsWith(x, p)); if (f) p += f.length; return f }
  const need = (x: string) => { if (!eat(x)) throw new Error(src[p] ? `"${src.slice(p, p + 8)}" 앞에 ${x}가 있어야 합니다.` : `식 끝에 ${x}가 빠졌습니다.`) }
  const num = (v: Val): number | null => {
    if (v === null || typeof v === 'number') return v
    if (typeof v === 'boolean') return +v
    throw new Error(`글자 "${v}"로는 계산할 수 없습니다. 숫자 열인지 확인해 주세요.`)
  }
  const math = (f: (...a: number[]) => number, ...n: Node[]): Node => i => { const v = n.map(x => num(x(i))); return v.includes(null) ? null : f(...(v as number[])) }
  const isVar = (n: string) => Object.hasOwn(vars, n)
  const column = (name: string): Node => {
    if (isVar(name)) return () => vars[name]
    const c = t.cols.find(c => c.name === name)
    if (!c) throw new Error(`"${name}" 열이 없습니다.`)
    return c.kind === 'num' ? i => (Number.isNaN(c.num[i]) ? null : c.num[i]) : i => cell(c, i) || null
  }
  const or = (): Node => { let a = and(); while (eat('||', 'or ', '또는')) { const l = a, r = and(); a = i => truthy(l(i)) || truthy(r(i)) } return a }
  const and = (): Node => { let a = compare(); while (eat('&&', 'and ', '그리고')) { const l = a, r = compare(); a = i => truthy(l(i)) && truthy(r(i)) } return a }
  const compare = (): Node => {
    const a = add(), op = eat('<=', '>=', '==', '!=', '≤', '≥', '≠', '<', '>', '=')
    if (!op) return a
    const b = add()
    return i => {
      const x = a(i), y = b(i)
      if (x === null || y === null) return null
      if (op === '=' || op === '==') return String(x) === String(y)
      if (op === '!=' || op === '≠') return String(x) !== String(y)
      const u = num(x)!, v = num(y)!
      return op === '<' ? u < v : op === '>' ? u > v : op === '<=' || op === '≤' ? u <= v : u >= v
    }
  }
  const add = (): Node => { let a = times(); for (;;) { const op = eat('+', '-', '−'); if (!op) return a; a = math(op === '+' ? (x, y) => x + y : (x, y) => x - y, a, times()) } }
  const times = (): Node => { let a = sign(); for (;;) { const op = eat('**') ? (p -= 2, '') : eat('*', '×', '/', '÷', '%'); if (!op) return a; a = math(op === '%' ? (x, y) => x - y * Math.floor(x / y) : op === '/' || op === '÷' ? (x, y) => x / y : (x, y) => x * y, a, sign()) } }
  const sign = (): Node => (eat('-', '−') ? math(x => -x, sign()) : eat('+') ? sign() : power())
  const power = (): Node => { const a = atom(); return eat('**', '^') ? math((x, y) => x ** y, a, sign()) : a }
  const atom = (): Node => {
    skip()
    if (eat('(')) { const a = or(); need(')'); return a }
    const q = src[p]
    if (q === '"' || q === "'" || q === '“') {
      const e = src.slice(p + 1).search(q === '“' ? /[”"]/ : new RegExp(q))
      if (e < 0) throw new Error('닫는 따옴표가 빠졌습니다.')
      const s = src.slice(p + 1, p + 1 + e)
      p += e + 2
      return () => s
    }
    if (q === '[') {
      const hit = [...names, ...Object.keys(vars)].find(n => src.startsWith(`[${n}]`, p))
      const e = src.indexOf(']', p)
      if (!hit && e < 0) throw new Error('열 이름을 닫는 ]가 빠졌습니다.')
      const n = hit ?? src.slice(p + 1, e)
      p += n.length + 2
      return column(n)
    }
    const d = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(src.slice(p))
    if (d) { p += d[0].length; const v = +d[0]; return () => v }
    const w = /^[\p{L}_][\p{L}\p{N}_]*/u.exec(src.slice(p))?.[0]
    if (w && /^\s*\(/.test(src.slice(p + w.length)) && !names.some(n => n.length > w.length && src.startsWith(n, p))) {
      const f = ALIAS[w] ?? w.toLowerCase()
      if (f !== 'if' && !Object.hasOwn(FN, f)) throw new Error(`"${w}"라는 함수는 없습니다.`)
      p += w.length
      need('(')
      const a: Node[] = []
      if (!eat(')')) { do a.push(or()); while (eat(',')); need(')') }
      if (f === 'if') {
        if (a.length !== 3) throw new Error('if에는 조건, 맞을 때 값, 아닐 때 값 세 개를 쉼표로 나눠 넣어 주세요.')
        return i => { const c = a[0](i); return c === null ? null : truthy(c) ? a[1](i) : a[2](i) }
      }
      const [lo, hi] = FN[f].args
      if (a.length < lo || a.length > hi) throw new Error(`${w}에 넣은 값의 수가 맞지 않습니다.`)
      return math(FN[f].run, ...a)
    }
    const n = names.find(n => src.startsWith(n, p))
    if (w && isVar(w) && !(n && n.length > w.length)) { p += w.length; return column(w) }
    if (n) { p += n.length; return column(n) }
    if (w?.toLowerCase() === 'pi' || q === 'π') { p += w?.length ?? 1; return () => Math.PI }
    if (w) throw new Unknown(w, `"${w}"을(를) 이해하지 못했습니다.`)
    throw new Error(q ? `"${q}"을(를) 이해하지 못했습니다.` : '식이 중간에 끝났습니다.')
  }
  const all = or()
  skip()
  if (p < src.length) throw new Error(`"${src.slice(p, p + 10)}" 앞에 +, × 같은 기호가 필요합니다.`)
  return all
}
const truthy = (v: Val) => v !== null && v !== false && v !== 0 && v !== ''

/** 결과가 숫자면 숫자 열, 글자나 예/아니요면 범주 열이 된다. */
export function compute(src: string, name: string, t: Table, vars?: Record<string, number>): { col: Column; empty: number } {
  const f = parseFormula(src, t, vars)
  const v = Array.from({ length: t.n }, (_, i) => f(i)).map(x => (typeof x === 'number' && !Number.isFinite(x) ? null : x))
  const empty = v.filter(x => x === null).length
  if (v.every(x => x === null || typeof x === 'number')) return { col: numCol(name, v.map(x => (x === null ? NaN : (x as number)))), empty }
  const text = v.map(x => (x === null ? null : typeof x === 'boolean' ? (x ? '예' : '아니요') : String(x)))
  const cats = [...new Set(text.filter(x => x !== null))].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }))
  const at = new Map(cats.map((c, i) => [c, i]))
  return { col: catCol(name, text.map(x => (x === null ? NaN : at.get(x)!)), cats), empty }
}
