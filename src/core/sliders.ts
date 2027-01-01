/** 식에 넣어 쓰고, 움직이면 값이 바뀌는 수 */
export interface Slider { name: string; value: number; min: number; max: number }

const WORD = /^[\p{L}_][\p{L}\p{N}_]*$/u
/** 식에서 다른 뜻으로 쓰는 말 */
const TAKEN = ['x', 'pi', 'or', 'and', 'if', '또는', '그리고']

/** 손으로 고친 작업 파일이 들어와도 쓸 수 있는 것만 남긴다. */
export const readSliders = (v: unknown): Slider[] => (Array.isArray(v) ? v : []).filter((s): s is Slider => !!s && typeof s.name === 'string' && WORD.test(s.name) && [s.value, s.min, s.max].every(Number.isFinite) && s.max > s.min).slice(0, 12)
export const valuesOf = (l: Slider[]): Record<string, number> => Object.fromEntries(l.map(s => [s.name, s.value]))

/** 1, 2, 5, 10, 20, 50 … 가운데 v와 가장 가까우면서 작지 않은 수 */
export function roundUp(v: number) {
  const p = 10 ** Math.floor(Math.log10(v) + 1e-9)
  return +([1, 2, 5, 10].find(k => k * p >= v * (1 - 1e-9))! * p).toPrecision(3)
}
/** 전체를 100칸에서 200칸 정도로 나누는, 읽기 쉬운 한 칸 */
export const stepOf = ({ min, max }: Slider) => roundUp((max - min) / 200)
/** 칸에 맞추고 범위 안에 둔다. 0.30000000000000004 같은 꼬리는 잘라 낸다. */
export const snap = (s: Slider, v: number) => { const k = stepOf(s); return Math.max(s.min, Math.min(s.max, +(Math.round(v / k) * k).toPrecision(10))) }

/** 슬라이더 이름으로 쓸 수 없으면 이유를 돌려준다. */
export function badName(name: string, others: string[]): string {
  if (!WORD.test(name)) return '이름은 글자로 시작하고 빈칸 없이 써 주세요.'
  return TAKEN.includes(name.toLowerCase()) ? `"${name}"은(는) 식에서 다른 뜻으로 쓰여요.` : others.includes(name) ? `"${name}"이라는 이름이 이미 있어요.` : ''
}
export function freeName(others: string[]) {
  for (const c of 'abcdefghijklmnopqrstuvw') if (!others.includes(c)) return c
  for (let i = 1; ; i++) if (!others.includes(`a${i}`)) return `a${i}`
}
export const newSlider = (name: string): Slider => ({ name, value: 1, min: 0, max: 10 })
/** 식에 쓴 슬라이더 이름을 바꾼다. 대괄호 안의 열 이름과 따옴표 안의 글자는 건드리지 않는다. */
export const renameIn = (expr: string, from: string, to: string) =>
  expr.split(/(\[[^\]]*\]|"[^"]*"|'[^']*')/).map((s, i) => (i % 2 ? s : s.replace(/[\p{L}_][\p{L}\p{N}_]*/gu, w => (w === from ? to : w)))).join('')
