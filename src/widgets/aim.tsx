import { useMemo, useRef } from 'react'
import { fmt, type Column } from '../core/table'
import { linreg, mean } from '../core/stats'
import { inside, squares, type Aim } from '../core/play'
import { Check } from './parts'

type Span = [number, number]
interface Frame { ex: Span; ey: Span; xs: (v: number) => number; ys: (v: number) => number }

/** 저장된 선은 지금 보는 두 축에서 맞춘 것일 때만 쓴다. 처음에는 평균 높이의 수평선에서 시작한다. */
export function useAim(s: any, x?: Column, y?: Column) {
  const axes = `${x?.name}|${y?.name}`
  return useMemo(() => {
    if (!s.hand || !x || !y) return null
    const rows = Array.from(x.num, (_, i) => i).filter(i => !Number.isNaN(x.num[i] + y.num[i]))
    if (rows.length < 3) return null
    const px = rows.map(i => x.num[i]), py = rows.map(i => y.num[i])
    const fit = linreg(px, py), saved = s.aim
    const mine: Aim = saved?.axes === axes && Number.isFinite(saved.a) && Number.isFinite(saved.b) ? { a: saved.a, b: saved.b } : { a: 0, b: mean(py) }
    const auto: Aim | null = Number.isFinite(fit.slope) ? { a: fit.slope, b: fit.intercept } : null
    return { axes, rows, px, py, mine, auto, mineSum: squares(px, py, mine), autoSum: auto ? squares(px, py, auto) : NaN }
  }, [s.hand, s.aim, x, y])
}
export type Aimed = NonNullable<ReturnType<typeof useAim>>

/** 손잡이가 달린 선. 가운데를 끌면 위아래로 옮기고, 양 끝을 끌면 반대쪽 끝을 붙든 채 기울인다. */
export function AimLine({ id, aim, d, w, h, versus, square, set }: { id: string; aim: Aimed; d: Frame; w: number; h: number; versus: boolean; square: boolean; set: (a: Aim) => void }) {
  const hold = useRef<{ part: 'a' | 'mid' | 'b'; from: Aim; y: number; pin: [number, number] } | null>(null)
  const { mine } = aim, f = (v: number) => mine.a * v + mine.b
  const seen = inside(mine, d.ex, d.ey)
  const spot = (k: number) => { const x = seen![0] + (seen![1] - seen![0]) * k; return [x, f(x)] as [number, number] }
  const toX = (px: number) => d.ex[0] + ((px - d.xs(d.ex[0])) / (d.xs(d.ex[1]) - d.xs(d.ex[0]))) * (d.ex[1] - d.ex[0])
  const toY = (py: number) => d.ey[0] + ((py - d.ys(d.ey[0])) / (d.ys(d.ey[1]) - d.ys(d.ey[0]))) * (d.ey[1] - d.ey[0])
  const tilt = (pin: [number, number], x: number, y: number, left: boolean): Aim => {
    const gap = (d.ex[1] - d.ex[0]) * 0.06, dx = left ? Math.min(-gap, x - pin[0]) : Math.max(gap, x - pin[0])
    const a = (y - pin[1]) / dx
    return { a, b: pin[1] - a * pin[0] }
  }
  const grab = (part: 'a' | 'mid' | 'b', name: string) => ({
    tabIndex: 0, role: 'button', 'aria-label': `${name}. 위아래 화살표로도 움직입니다`,
    onPointerDown: (e: React.PointerEvent<SVGElement>) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect()
      hold.current = { part, from: mine, y: toY(e.clientY - r.top), pin: spot(part === 'a' ? 0.9 : 0.1) }
    },
    onPointerMove: (e: React.PointerEvent<SVGElement>) => {
      e.stopPropagation()
      const q = hold.current
      if (!q) return
      const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect(), x = toX(e.clientX - r.left), y = toY(e.clientY - r.top)
      set(q.part === 'mid' ? { a: q.from.a, b: q.from.b + y - q.y } : tilt(q.pin, x, y, q.part === 'a'))
    },
    onPointerUp: (e: React.PointerEvent) => { e.stopPropagation(); hold.current = null },
    onPointerCancel: () => { hold.current = null },
    onKeyDown: (e: React.KeyboardEvent) => {
      const dir = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0
      if (!dir) return
      e.preventDefault()
      const step = dir * (d.ey[1] - d.ey[0]) * 0.01
      if (part === 'mid') set({ a: mine.a, b: mine.b + step })
      else { const p = spot(part === 'a' ? 0.1 : 0.9); set(tilt(spot(part === 'a' ? 0.9 : 0.1), p[0], p[1] + step, part === 'a')) }
    },
  })
  const draw = (l: Aim) => ({ x1: d.xs(d.ex[0]), y1: d.ys(l.a * d.ex[0] + l.b), x2: d.xs(d.ex[1]), y2: d.ys(l.a * d.ex[1] + l.b) })
  const faint = { fillOpacity: Math.max(0.02, Math.min(0.12, 3 / aim.rows.length)), strokeOpacity: Math.max(0.14, Math.min(0.5, 12 / aim.rows.length)) }
  const some = aim.rows.length > 400 ? [] : aim.px.map((x, k) => ({ k, x: d.xs(x), y: d.ys(aim.py[k]), on: d.ys(f(x)) }))
  return (
    <>
      <g clipPath={`url(#c${id})`}>
        {square && aim.rows.length <= 150 && some.map(p => { const s = Math.abs(p.y - p.on), right = (mine.a > 0) === (p.y > p.on); return <rect key={p.k} className="sq" style={faint} x={right ? p.x : p.x - s} y={Math.min(p.y, p.on)} width={s} height={s} /> })}
        {some.map(p => <line key={p.k} className="gap1" x1={p.x} x2={p.x} y1={p.y} y2={p.on} />)}
        {versus && aim.auto && <line className="auto" {...draw(aim.auto)} />}
        <line className="mine" {...draw(mine)} />
      </g>
      {seen && <>
        <line className="grab" x1={d.xs(seen[0])} y1={d.ys(f(seen[0]))} x2={d.xs(seen[1])} y2={d.ys(f(seen[1]))} {...grab('mid', '선 옮기기')} tabIndex={-1} aria-hidden />
        {([['a', 0.1, '왼쪽 끝 기울이기'], ['mid', 0.5, '선 위아래로 옮기기'], ['b', 0.9, '오른쪽 끝 기울이기']] as const).map(([k, q, name]) => {
          const [x, y] = spot(q)
          return <g key={k} className={`knob ${k}`} transform={`translate(${d.xs(x)} ${Math.max(12, Math.min(h - 50, d.ys(y)))})`} {...grab(k, name)}><circle r="20" className="area1" /><circle r="8.5" />{k === 'mid' && <path d="M-3 -1.5L0 -4.5L3 -1.5M-3 1.5L0 4.5L3 1.5" />}</g>
        })}
      </>}
    </>
  )
}

const big = (v: number) => { const r = +v.toPrecision(4); return Math.abs(r) >= 1000 ? r.toLocaleString() : fmt(r) }
const signed = (v: number) => `${v < 0 ? '−' : '+'} ${fmt(Math.abs(+v.toPrecision(3)))}`
const formula = (l: Aim, x: string, y: string) => <>{y} = {l.a < 0 ? '−' : ''}{fmt(Math.abs(+l.a.toPrecision(3)))} × {x} {signed(l.b)}</>

export function AimPanel({ aim, x, y, versus, square, set }: { aim: Aimed; x: string; y: string; versus: boolean; square: boolean; set: (p: Record<string, unknown>) => void }) {
  const more = aim.autoSum > 0 ? aim.mineSum / aim.autoSum - 1 : aim.mineSum > 0 ? Infinity : 0
  return (
    <div className="aim">
      <div className="eq mine"><i /><b>내 선</b><span>{formula(aim.mine, x, y)}</span><em>오차 제곱의 합 {big(aim.mineSum)}</em></div>
      {versus && aim.auto && <div className="eq auto"><i /><b>컴퓨터의 선</b><span>{formula(aim.auto, x, y)}</span><em>오차 제곱의 합 {big(aim.autoSum)}</em></div>}
      <div className="looks in"><Check label="컴퓨터의 선과 비교" on={versus} set={versus => set({ versus })} />{aim.rows.length <= 150 && <Check label="오차를 사각형으로" on={square} set={square => set({ square })} />}
        {versus && aim.auto && <small>{more < 0.01 ? '컴퓨터의 선과 거의 같아요!' : Number.isFinite(more) ? `내 선의 오차가 ${more >= 1 ? `${fmt(+(more + 1).toFixed(1))}배예요.` : `${Math.round(more * 100)}% 더 커요.`}` : ''}</small>}</div>
    </div>
  )
}
