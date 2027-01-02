import { useEffect, useMemo, useRef, useState } from 'react'
import { Eraser, Move, Pencil, SprayCan } from 'lucide-react'
import { DOTS, dot, GROUPS, near, readDots, SHAPES, type Dot } from '../core/paint'
import type { Settings } from '../engine/types'
import { setSettings, toast } from '../store'
import { Frame, Part } from './Frame'
import { Check, paint, useLinked, useSize, type ViewProps } from './parts'

const TOOLS = [['pen', '점 찍기', Pencil], ['spray', '뿌리기', SprayCan], ['move', '옮기기', Move], ['erase', '지우개', Eraser]] as const
type Tool = (typeof TOOLS)[number][0]
interface Stroke { id: number; dots: Dot[]; x: number; y: number; hold: number; timer: number; full?: boolean }
const L = 34, B = 26, T = 8

/** 빈 좌표에 점을 찍어 데이터를 만든다. 손을 뗄 때마다 한 번씩 저장하므로 되돌리기도 한 획씩이다. */
export function PaintView({ id, s, view }: ViewProps) {
  const set = (p: Settings) => setSettings(id, p, 'dots' in p)
  const saved = useMemo(() => readDots(s.dots), [s.dots])
  const [live, setLive] = useState<Dot[] | null>(null)
  const dots = live ?? saved
  useEffect(() => setLive(null), [saved])
  const [tool, pick] = useState<Tool>('pen')
  const [k, setK] = useState(0)
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null)
  const hot = useLinked(view?.table)
  const size: number = s.size
  const side = Math.max(60, Math.min(w - L - 12, h - T - B)), x0 = Math.max(L, (w - side) / 2 + 8)
  const px = (v: number) => x0 + (v / 100) * side, py = (v: number) => T + side - (v / 100) * side
  const act = useRef<Stroke | null>(null)
  useEffect(() => () => clearInterval(act.current?.timer), [])
  useEffect(() => {
    const c = canvas.current
    if (!c || w < 100) return
    const q = devicePixelRatio || 1
    c.width = w * q; c.height = h * q
    const g = c.getContext('2d')!
    g.scale(q, q)
    const r = dots.length > 600 ? 3.5 : 5
    dots.forEach((d, i) => {
      g.globalAlpha = hot && !live && !hot.has(i) ? 0.2 : 0.85
      g.beginPath(); g.arc(px(d[0]), py(d[1]), r, 0, 7); g.fillStyle = paint(d[2]); g.fill()
      if (hot && !live && hot.has(i)) { g.globalAlpha = 1; g.lineWidth = 1.6; g.strokeStyle = '#1f2547'; g.stroke() }
    })
  }, [dots, w, h, hot, live])
  const at = (e: React.PointerEvent) => { const b = ref.current!.getBoundingClientRect(); return { x: ((e.clientX - b.left - x0) / side) * 100, y: ((T + side - (e.clientY - b.top)) / side) * 100 } }
  const show = () => setLive([...act.current!.dots])
  const add = (...d: Dot[]) => {
    const a = act.current!
    const room = DOTS - a.dots.length
    if (d.length > room && !a.full) { a.full = true; toast(`점은 ${DOTS.toLocaleString()}개까지 찍을 수 있어요.`) }
    a.dots.push(...d.slice(0, room))
  }
  const spray = () => { const a = act.current!; add(...Array.from({ length: 2 }, () => near(a.x, a.y, size, k, Math.random))); show() }
  const wipe = () => { const a = act.current!; a.dots = a.dots.filter(d => Math.hypot(d[0] - a.x, d[1] - a.y) > size / 2); show() }
  const end = (e: React.PointerEvent) => {
    const a = act.current
    if (!a || a.id !== e.pointerId) return
    clearInterval(a.timer)
    act.current = null
    if (JSON.stringify(a.dots) === JSON.stringify(saved)) setLive(null)
    else set({ dots: a.dots })
  }
  const round = tool === 'spray' || tool === 'erase'
  const count = GROUPS.map((_, i) => dots.filter(d => d[2] === i).length)
  return (
    <Frame flush side={<>
      <Part title="그리기">
        <div className="seg tools" role="group" aria-label="도구">{TOOLS.map(([t, name, Icon]) => <button key={t} aria-pressed={tool === t} onClick={() => pick(t)}><Icon size={16} />{name}</button>)}</div>
        <div className="inks" role="group" aria-label="무리">{GROUPS.map((g, i) => <button key={g} aria-pressed={k === i && tool !== 'move' && tool !== 'erase'} style={{ '--ink': paint(i) } as React.CSSProperties} onClick={() => { setK(i); if (tool === 'move' || tool === 'erase') pick('pen') }}><i />{g}{count[i] > 0 && <small>{count[i]}</small>}</button>)}</div>
        {round && <label className="field"><span>도구 크기</span><input type="range" aria-label="도구 크기" min={6} max={60} value={size} onChange={e => set({ size: +e.target.value })} /></label>}
      </Part>
      <Part title="예시와 목표" more>
        <Check label="무리를 목표로 넣기" on={!!s.group} set={group => set({ group })} />
        <div className="field" role="group" aria-label="예시로 채우기"><span>예시로 채우기</span><div className="chips">{SHAPES.map(([name, make]) => <button key={name} onClick={() => set({ dots: make() })}>{name}</button>)}</div></div>
      </Part></>}>
      <div className="plot board" ref={ref} style={{ cursor: round ? 'none' : tool === 'move' ? 'grab' : 'crosshair' }}
        onPointerDown={e => {
          if (e.button || act.current) return
          const { x, y } = at(e)
          if (x < -3 || x > 103 || y < -3 || y > 103) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const a: Stroke = { id: e.pointerId, dots: [...saved], x, y, hold: -1, timer: 0 }
          act.current = a
          if (tool === 'pen') { add(dot(x, y, k)); show() }
          else if (tool === 'spray') { spray(); a.timer = window.setInterval(spray, 45) }
          else if (tool === 'erase') wipe()
          else { let b = (16 / side) * 100; a.dots.forEach((d, i) => { const q = Math.hypot(d[0] - x, d[1] - y); if (q < b) { b = q; a.hold = i } }) }
        }}
        onPointerMove={e => {
          const p = at(e), a = act.current
          setRing(round && p.x > -5 && p.x < 105 && p.y > -5 && p.y < 105 ? p : null)
          if (!a || a.id !== e.pointerId) return
          // 펜은 끌면 조금씩 띄어 찍는다.
          if (tool === 'pen') { if (Math.hypot(p.x - a.x, p.y - a.y) < 4) return; a.x = p.x; a.y = p.y; if (p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100) { add(dot(p.x, p.y, k)); show() } return }
          a.x = p.x; a.y = p.y
          if (tool === 'erase') wipe()
          else if (tool === 'move' && a.hold >= 0) { a.dots[a.hold] = dot(p.x, p.y, a.dots[a.hold][2]); show() }
        }}
        onPointerUp={end} onPointerCancel={end} onPointerLeave={() => setRing(null)}>
        {w > 100 && h > 100 && <svg width={w} height={h} role="img" aria-label={`점 ${dots.length}개를 찍은 좌표`}><g className="axes">
          <rect className="panel-box" x={x0} y={T} width={side} height={side} />
          {[0, 20, 40, 60, 80, 100].map(v => <g key={v}><line x1={px(v)} x2={px(v)} y1={T} y2={T + side} /><line x1={x0} x2={x0 + side} y1={py(v)} y2={py(v)} /><text x={px(v)} y={T + side + 17} textAnchor="middle">{v}</text>{v > 0 && <text x={x0 - 7} y={py(v) + 4} textAnchor="end">{v}</text>}</g>)}
          <text className="name" x={x0 + side - 2} y={T + side - 7} textAnchor="end">x</text><text className="name" x={x0 + 7} y={T + 15}>y</text></g></svg>}
        <canvas ref={canvas} style={{ width: w, height: h }} />
        {ring && round && <svg width={w} height={h} className="over"><circle cx={px(ring.x)} cy={py(ring.y)} r={(size / 200) * side} fill={tool === 'spray' ? paint(k) : '#fff'} fillOpacity={tool === 'spray' ? 0.12 : 0.5} stroke={tool === 'spray' ? paint(k) : '#636a80'} strokeWidth="1.5" /></svg>}
        {!dots.length && <p className="board-tip">여기를 눌러 점을 찍어 보세요</p>}
      </div>
      <footer><span>점 <b>{dots.length.toLocaleString()}</b>개</span>{dots.length > 0 && <button onClick={() => set({ dots: [] })}>모두 지우기</button>}</footer>
    </Frame>
  )
}
