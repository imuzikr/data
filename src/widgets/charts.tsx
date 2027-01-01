import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Hand, Maximize, Minus, Plus, SlidersHorizontal, TrendingUp, SquareDashedMousePointer } from 'lucide-react'
import { cell, features, fmt, target, type Column, type Table } from '../core/table'
import { extent, linreg, mean, present, quantile, rng, sd, ticks } from '../core/stats'
import { growWindow, tallFor } from '../store'
import { AimLine, AimPanel, useAim } from './aim'
import { DotPanels, MOST } from './dots'
import { layout, panelsOf, type Panel } from '../core/split'
import { Check, Legend, PanelName, Seg, SplitPick, Pick, Spots, useHeld, byName, cats, names, nums, paint, ramp, telling, useLinked, pickRows, useSet, useSize, type ViewProps } from './parts'

export const pad = { l: 56, r: 16, t: 12, b: 44 }
export const roomy = ([a, b]: [number, number], k = 0.05): [number, number] => (b > a ? [a - (b - a) * k, b + (b - a) * k] : [a - 1, b + 1])

export function Axes({ w, h, x, y, xs, ys, xt, yt }: { w: number; h: number; x: string; y: string; xs: (v: number) => number; ys: (v: number) => number; xt: number[]; yt: number[] }) {
  return (
    <g className="axes">
      {xt.map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={pad.t} y2={h - pad.b} /><text x={xs(v)} y={h - pad.b + 17} textAnchor="middle">{fmt(v)}</text></g>)}
      {yt.map(v => <g key={v}><line x1={pad.l} x2={w - pad.r} y1={ys(v)} y2={ys(v)} /><text x={pad.l - 8} y={ys(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      <text className="name" x={(pad.l + w - pad.r) / 2} y={h - 8} textAnchor="middle">{x}</text>
      <text className="name" transform={`translate(18 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle">{y}</text>
    </g>
  )
}

/** 나란히 놓은 그래프들의 눈금 */
function SplitAxes({ panels, w, h, x, y, frame, xt, yt }: { panels: Panel[]; w: number; h: number; x: string; y: string; frame: (p: Panel) => { xs: (v: number) => number; ys: (v: number) => number }; xt: number[]; yt: number[] }) {
  return (
    <g className="axes">
      {panels.map(p => { const { xs, ys } = frame(p); return <g key={p.k}><rect className="panel-box" x={p.l} y={p.t} width={Math.max(0, p.r - p.l)} height={Math.max(0, p.b - p.t)} />
        {xt.map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={p.t} y2={p.b} />{p.low && <text x={xs(v)} y={p.b + 16} textAnchor="middle">{fmt(v)}</text>}</g>)}
        {yt.map(v => <g key={v}><line x1={p.l} x2={p.r} y1={ys(v)} y2={ys(v)} />{p.left && <text x={p.l - 8} y={ys(v) + 4} textAnchor="end">{fmt(v)}</text>}</g>)}</g> })}
      <text className="name" x={(pad.l + w - pad.r) / 2} y={h - 8} textAnchor="middle">{x}</text>
      <text className="name" transform={`translate(18 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle">{y}</text>
    </g>
  )
}

/** 점의 모양. 넓이가 비슷하게 보이도록 크기를 맞춘다. */
const SHAPES: ((r: number) => string)[] = [
  r => `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`,
  r => { const a = r * 0.89; return `M${-a} ${-a}H${a}V${a}H${-a}Z` },
  r => { const a = r * 1.25; return `M0 ${-a}L${a} ${a * 0.75}H${-a}Z` },
  r => { const a = r * 1.28; return `M0 ${-a}L${a} 0L0 ${a}L${-a} 0Z` },
  r => { const a = r * 1.2, b = r * 0.42; return `M${-b} ${-a}H${b}V${-b}H${a}V${b}H${b}V${a}H${-b}V${b}H${-a}V${-b}H${-b}Z` },
  r => { const a = r * 1.25; return `M0 ${a}L${a} ${-a * 0.75}H${-a}Z` },
]
const shapeable = (c: Column) => c.kind === 'cat' && c.cats.length <= SHAPES.length

/** 끄는 동안 곧바로 그려 보고, 잠깐 멈추면 저장하는 값. 저장할 때마다 뒤 위젯이 다시 계산되기 때문이다. */
function useLive(s: ViewProps['s'], save: (p: ViewProps['s']) => void) {
  const [live, setLive] = useState<ViewProps['s']>({})
  const wait = useRef<{ t: number; p: ViewProps['s'] }>({ t: 0, p: {} })
  const flush = () => { clearTimeout(wait.current.t); const p = wait.current.p; wait.current.p = {}; if (Object.keys(p).length) save(p) }
  useEffect(() => setLive({ ...wait.current.p }), [s])
  useEffect(() => flush, [])
  const tweak = (p: ViewProps['s']) => { setLive(l => ({ ...l, ...p })); Object.assign(wait.current.p, p); clearTimeout(wait.current.t); wait.current.t = window.setTimeout(flush, 250) }
  return [{ ...s, ...live }, tweak] as const
}

type Span = [number, number]
/** 화면의 한 점을 붙든 채 k배로 좁히거나 넓히고 by만큼 민다. 전체 범위 밖으로는 나가지 않는다. */
function squeeze(now: Span, full: Span, k: number, at: number, by = 0): Span {
  const most = full[1] - full[0], len = Math.min(most, Math.max(most / 50, (now[1] - now[0]) * k))
  const lo = now[0] + (now[1] - now[0]) * at - len * at - len * by
  const a = Math.min(full[1] - len, Math.max(full[0], lo))
  return [a, a + len]
}

const RGB = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
/** 자리마다 가까운 점들이 어느 범주에 몰려 있는지 계산해 작은 그림으로 만든다. 뚜렷할수록 진하다. */
function regions(x: Column, y: Column, color: Column, full: [Span, Span], view: [Span, Span], only: (i: number) => boolean) {
  const W = 72, H = 48, K = color.cats.length
  const all = Array.from({ length: x.num.length }, (_, i) => i).filter(i => !Number.isNaN(x.num[i] + y.num[i] + color.num[i]) && only(i))
  const step = Math.max(1, all.length / 1500), rows = Array.from({ length: Math.min(all.length, 1500) }, (_, i) => all[Math.floor(i * step)])
  const ux = (v: number) => (v - full[0][0]) / (full[0][1] - full[0][0]), uy = (v: number) => (v - full[1][0]) / (full[1][1] - full[1][0])
  const px = rows.map(i => ux(x.num[i])), py = rows.map(i => uy(y.num[i])), pc = rows.map(i => color.num[i])
  const img = new ImageData(W, H), rgb = color.cats.map((_, k) => RGB(paint(k))), w = new Float64Array(K)
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const a = ux(view[0][0] + ((c + 0.5) / W) * (view[0][1] - view[0][0])), b = uy(view[1][1] - ((r + 0.5) / H) * (view[1][1] - view[1][0]))
    w.fill(0)
    for (let i = 0; i < px.length; i++) { const q = (px[i] - a) ** 2 + (py[i] - b) ** 2 + 0.0016; w[pc[i]] += 1 / (q * q) }
    let one = 0, sum = 0
    for (let k = 0; k < K; k++) { sum += w[k]; if (w[k] > w[one]) one = k }
    let two = 0
    for (let k = 0; k < K; k++) if (k !== one && w[k] > two) two = w[k]
    img.data.set([...rgb[one], sum ? 18 + 62 * ((w[one] - two) / sum) : 0], (r * W + c) * 4)
  }
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  c.getContext('2d')!.putImageData(img, 0, 0)
  return c
}

const Tune = ({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) => (
  <label className="tune"><span>{label}</span><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} /><output>{show}</output></label>
)

export function ScatterView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState<[number, number, number, number] | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number; i: number } | null>(null)
  const [focus, setFocus] = useState<number | null>(null)
  const best = useMemo(() => telling(t), [t])
  const list = nums(t)
  const tg = target(t)
  const cy = byName(t, s.y) ?? (tg?.kind === 'num' ? tg : best[1] ?? list[1] ?? list[0])
  const cx = byName(t, s.x) ?? best.find(c => c !== cy) ?? list[0]
  const color = s.color === '' ? undefined : byName(t, s.color) ?? (tg?.kind === 'cat' ? tg : undefined)
  const hot = useLinked(t)
  const size = byName(t, s.size), label = byName(t, s.label), by = byName(t, s.shape)
  const shape = by && shapeable(by) ? by : undefined
  const [more, setMore] = useState(!!(s.size || s.label || s.shape))
  const [look, tweak] = useLive(s, set)
  // 점이 많을수록 작고 옅게 그리는 것이 기본이고, 직접 정하면 그 값을 따른다.
  const pt: number = look.pt ?? (t.n > 5000 ? 2.5 : t.n > 1000 ? 3.5 : 5), alpha: number = look.alpha ?? (t.n > 5000 ? 50 : 80)
  // 예전 작업 파일에는 켜고 끄는 값만 들어 있다.
  const jitter: number = look.jitter === true ? 2 : look.jitter || 0
  // 확대한 범위는 그 축을 보는 동안만 쓰고 저장하지 않는다.
  const axes = `${cx?.name}|${cy?.name}`
  const [zoomed, setZoomed] = useState<{ axes: string; x: Span; y: Span } | null>(null)
  const zoom = zoomed?.axes === axes ? zoomed : null
  const [hand, setHand] = useState(false)
  const split = useMemo(() => panelsOf(t, s.split), [t, s.split])
  const heldX = useHeld(`${cx?.name}`, useMemo(() => (cx ? extent(cx.num) : [0, 1]), [cx])), heldY = useHeld(`${cy?.name}`, useMemo(() => (cy ? extent(cy.num) : [0, 1]), [cy]))
  const d = useMemo(() => {
    if (!cx || !cy || w < 120 || h < 120) return null
    const ax = heldX, ay = heldY, j = jitter / 100
    const full: [Span, Span] = [roomy(ax, 0.05 + j), roomy(ay, 0.05 + j)], ex = zoom?.x ?? full[0], ey = zoom?.y ?? full[1]
    const panels: Panel[] = split ? layout(split.names.length, w, h, pad) : [{ k: 0, l: pad.l, r: w - pad.r, t: pad.t, b: h - pad.b, left: true, low: true }]
    const frame = (p: Panel) => ({ ex, ey, t: p.t, b: p.b, xs: (v: number) => p.l + ((v - ex[0]) / (ex[1] - ex[0])) * (p.r - p.l), ys: (v: number) => p.b - ((v - ey[0]) / (ey[1] - ey[0])) * (p.b - p.t) })
    const frames = panels.map(frame), { xs, ys } = frames[0], pw = panels[0].r - panels[0].l, ph = panels[0].b - panels[0].t
    const counts = new Array<number>(panels.length).fill(0)
    const px = new Float32Array(t.n), py = new Float32Array(t.n)
    const ok: number[] = []
    // 흩는 것은 화면 위치뿐이다. 값, 추세선, 상관계수는 원래 데이터를 그대로 쓴다.
    const rx = Math.abs(xs(ax[1]) - xs(ax[0])) * j, ry = Math.abs(ys(ay[1]) - ys(ay[0])) * j
    for (let i = 0; i < t.n; i++) {
      const k = split ? split.code[i] : 0, p = panels[k], q = frames[k]
      if (!p) { px[i] = py[i] = NaN; continue }
      px[i] = q.xs(cx.num[i]); py[i] = q.ys(cy.num[i])
      if (!Number.isNaN(px[i] + py[i])) counts[k]++
      if (j) { const q = rng(t.ids[i] * 7919 + 1), a = q() * 6.2832, m = Math.sqrt(q()); px[i] += rx * m * Math.cos(a); py[i] += ry * m * Math.sin(a) }
      // 확대해서 화면 밖으로 나간 점은 그리지도 고르지도 않는다.
      if (px[i] >= p.l - 0.5 && px[i] <= p.r + 0.5 && py[i] >= p.t - 0.5 && py[i] <= p.b + 0.5) ok.push(i)
    }
    return { full, ex, ey, xs, ys, px, py, ok, panels, frame, frames, counts, xt: ticks(ex[0], ex[1], split ? Math.max(2, pw / 55) : w / 90), yt: ticks(ey[0], ey[1], split ? Math.max(2, ph / 45) : h / 60) }
  }, [cx, cy, heldX, heldY, w, h, t, jitter, zoom, split])
  const gone = useMemo(() => (cx && cy ? Array.from(cx.num).filter((v, i) => Number.isNaN(v + cy.num[i])).length : 0), [cx, cy])
  const tint = useMemo(() => (s.areas && d && cx && cy && color?.kind === 'cat' ? d.panels.map(p => regions(cx, cy, color, d.full, [d.ex, d.ey], i => !split || split.code[i] === p.k)) : null), [s.areas, d, cx, cy, color, split])
  const now = useRef({ d, w, h, axes })
  now.current = { d, w, h, axes }
  const move = useCallback((k: number, x: number, y: number, dx = 0, dy = 0) => {
    const { d, axes } = now.current
    if (!d) return
    // 나란히 볼 때는 손이 닿은 그래프를 기준으로, 모든 그래프를 똑같이 확대한다.
    const far = (p: Panel) => Math.max(p.l - x, x - p.r, 0) + Math.max(p.t - y, y - p.b, 0)
    const p = d.panels.reduce((a, b) => (far(b) < far(a) ? b : a)), pw = p.r - p.l, ph = p.b - p.t
    const nx = squeeze(d.ex, d.full[0], k, (x - p.l) / pw, dx / pw), ny = squeeze(d.ey, d.full[1], k, (p.b - y) / ph, -dy / ph)
    const whole = nx[1] - nx[0] > (d.full[0][1] - d.full[0][0]) * 0.999
    setZoomed(whole ? null : { axes, x: nx, y: ny })
    setTip(null)
  }, [])
  // 리액트의 휠 이벤트는 기본 동작을 막을 수 없어 직접 건다.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const wheel = (e: WheelEvent) => { e.preventDefault(); const q = el.getBoundingClientRect(); move(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004)), e.clientX - q.left, e.clientY - q.top) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [move, ref, !cx || !cy])
  const fingers = useRef(new Map<number, { x: number; y: number }>())
  const act = useRef<'' | 'pick' | 'pan' | 'pinch'>('')

  const lines = useMemo(() => {
    if (!s.line || !cx || !cy) return []
    const ok = Array.from({ length: t.n }, (_, i) => i).filter(i => !Number.isNaN(cx.num[i]) && !Number.isNaN(cy.num[i]))
    const fit = (rows: number[]) => linreg(rows.map(i => cx.num[i]), rows.map(i => cy.num[i]))
    return (split?.names ?? ['']).flatMap((_, at) => {
      const here = split ? ok.filter(i => split.code[i] === at) : ok
      if (!s.each || color?.kind !== 'cat') return here.length > 2 ? [{ ...fit(here), at, k: 0, name: split ? '' : '상관계수', paint: '' }] : []
      return color.cats.flatMap((name, k) => { const rows = here.filter(i => color.num[i] === k); return rows.length > 2 ? [{ ...fit(rows), at, k, name, paint: paint(k) }] : [] }).map((l, k) => ({ ...l, k }))
    })
  }, [s.line, s.each, t, cx, cy, color, split])
  const aim = useAim(look, cx, cy)
  useEffect(() => {
    if (!d) return
    const c = canvas.current!
    const k = devicePixelRatio || 1
    c.width = w * k; c.height = h * k
    const g = c.getContext('2d')!
    g.scale(k, k)
    g.beginPath(); for (const p of d.panels) g.rect(p.l, p.t, p.r - p.l, p.b - p.t)
    if (zoom) g.clip()
    if (tint) { g.imageSmoothingQuality = 'high'; d.panels.forEach((p, k) => g.drawImage(tint[k], p.l, p.t, p.r - p.l, p.b - p.t)) }
    const sel = hot ?? new Set<number>(s.sel)
    const range = color?.kind === 'num' ? extent(color.num) : null
    const sr = size ? extent(size.num) : null
    const radius = (i: number) => { if (!sr) return pt; const v = size!.num[i]; return Number.isNaN(v) ? pt * 0.4 : pt * (0.5 + 1.7 * Math.sqrt((v - sr[0]) / (sr[1] - sr[0] || 1))) }
    // color-mix는 캔버스마다 지원이 달라 숫자 색은 미리 계산해 둔 단계로 칠한다.
    const steps = Array.from({ length: 21 }, (_, i) => mix(i / 20))
    const edge = (p?: Path2D) => { g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = '#1f2547'; if (p) g.stroke(p); else g.stroke() }
    const pass = (chosen: boolean) => {
      for (const i of d.ok) {
        const on = !sel.size || sel.has(t.ids[i])
        if (sel.size ? on !== chosen : chosen) continue
        const v = color ? color.num[i] : 0
        g.fillStyle = !color ? '#2e86de' : range ? (Number.isNaN(v) ? '#c9ccd3' : steps[Math.round(((v - range[0]) / (range[1] - range[0] || 1)) * 20)]) : paint(v)
        g.globalAlpha = (sel.size && !on) || (focus !== null && color?.kind === 'cat' && v !== focus) ? Math.min(0.13, alpha / 100) : alpha / 100
        const kind = shape ? shape.num[i] : 0
        if (!kind || Number.isNaN(kind)) { g.beginPath(); g.arc(d.px[i], d.py[i], radius(i), 0, 6.2832); g.fill(); if (chosen) edge() }
        else { const p = new Path2D(SHAPES[kind](radius(i))); g.save(); g.translate(d.px[i], d.py[i]); g.fill(p); if (chosen) edge(p); g.restore() }
      }
    }
    pass(false); pass(true)
    if (label) {
      // 글자가 겹쳐 읽을 수 없게 되지 않도록, 점이 많으면 고른 점에만 이름을 붙인다.
      const who = sel.size ? d.ok.filter(i => sel.has(t.ids[i])) : d.ok.length <= 80 ? d.ok : []
      g.globalAlpha = 1; g.font = '600 12px "Pretendard Variable", sans-serif'; g.textBaseline = 'middle'
      for (const i of who.slice(0, 200)) { const s = cell(label, i); g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.strokeText(s, d.px[i] + radius(i) + 4, d.py[i]); g.fillStyle = '#1f2547'; g.fillText(s, d.px[i] + radius(i) + 4, d.py[i]) }
    }
  }, [d, color, size, shape, label, s.sel, hot, focus, t, w, h, pt, alpha, tint, zoom])
  if (!cx || !cy) return <div className="empty"><p>숫자로 된 열이 두 개 이상 있어야 그릴 수 있어요.</p></div>
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="가로축" value={cx.name} options={list.map(c => c.name)} onChange={x => set({ x })} />
        <button className="swap" title="축 바꾸기" aria-label="가로축과 세로축 바꾸기" onClick={() => set({ x: cy.name, y: cx.name })}>⇄</button>
        <Pick label="세로축" value={cy.name} options={list.map(c => c.name)} onChange={y => set({ y })} />
        <Pick label="색" value={color?.name ?? ''} none="한 가지 색" options={names(t, c => c.kind !== 'text')} onChange={color => set({ color })} />
        <SplitPick t={t} value={s.split} onChange={split => { growWindow(id, tallFor('scatter', { ...s, split })); set({ split }) }} />
        <button className="ghost more fit" aria-label="선 맞추기" aria-pressed={!!s.hand} title="선을 직접 움직여 점에 맞춰 보기" onClick={() => { const p = { hand: !s.hand }; growWindow(id, tallFor('scatter', { ...s, ...p })); set(p) }}><TrendingUp size={16} /><span>선 맞추기</span></button>
        <button className="ghost more" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={16} />꾸미기</button>
      </div>
      <div className="panes">
      {more && <div className="tunes">
        <Tune label="점 크기" min={1} max={14} step={0.5} value={pt} show={String(pt)} onChange={pt => tweak({ pt })} />
        <Tune label="불투명도" min={5} max={100} step={5} value={alpha} show={`${alpha}%`} onChange={alpha => tweak({ alpha })} />
        <Tune label="흩뿌리기" min={0} max={10} step={0.5} value={jitter} show={jitter ? `${jitter}%` : '끔'} onChange={jitter => tweak({ jitter })} />
        <div className="ticks"><Check label="추세선" on={!!s.line} set={line => set({ line })} />
          {color?.kind === 'cat' && <Check label="범주마다 따로" on={!!s.each} off={!s.line} set={each => set({ each })} />}
          {color?.kind === 'cat' && <Check label="색 영역" on={!!s.areas} set={areas => set({ areas })} />}</div>
        {s.areas && color?.kind === 'cat' && <p>진한 곳일수록 한 범주의 점이 뚜렷하게 몰려 있어요.</p>}
        <div className="picks">
          <Pick label="크기 변수" value={size?.name ?? ''} none="모두 같게" options={list.map(c => c.name)} onChange={size => set({ size })} />
          <Pick label="모양 변수" value={shape?.name ?? ''} none="모두 동그라미" options={names(t, shapeable)} onChange={shape => set({ shape })} />
          <Pick label="이름표" value={label?.name ?? ''} none="붙이지 않음" options={names(t)} onChange={label => set({ label })} />
        </div>
        {jitter > 0 && <p>화면에서만 흩어요. 값과 추세선은 그대로예요.</p>}
        {(look.pt !== undefined || look.alpha !== undefined || jitter > 0) && <button className="ghost" onClick={() => tweak({ pt: undefined, alpha: undefined, jitter: 0 })}>처음 모습으로</button>}
      </div>}
      <div className="pane">
      {more && label && !s.sel.length && !hot && d && d.ok.length > 80 && <p className="hint">점이 많아서, 끌어서 고른 점에만 이름표를 붙입니다.</p>}
<div className="pane-top"><div>
      {color?.kind === 'cat' && color !== shape && <Legend col={color} on={setFocus} off={focus} />}
      {shape && <ul className="legend">{shape.cats.map((c, k) => <li key={c}><svg width="14" height="14" viewBox="-7 -7 14 14"><path d={SHAPES[k](4.8)} fill={shape === color ? paint(k) : '#636a80'} /></svg>{c}</li>)}</ul>}
      {color?.kind === 'num' && <div className="scale"><span>{fmt(extent(color.num)[0])}</span><i style={{ background: `linear-gradient(90deg, ${ramp(0)}, ${ramp(1)})` }} /><span>{fmt(extent(color.num)[1])}</span></div>}
      </div><div className="lens" role="group" aria-label="그래프 확대">
        <button aria-label="끌어서 고르기" title="끌어서 점 고르기" aria-pressed={!hand} onClick={() => setHand(false)}><SquareDashedMousePointer size={16} /></button>
        <button aria-label="끌어서 옮기기" title="끌어서 그래프 옮기기" aria-pressed={hand} onClick={() => setHand(true)}><Hand size={16} /></button>
        <button aria-label="그래프 확대" title="확대 (휠이나 두 손가락으로도 됩니다)" onClick={() => move(1 / 1.5, (pad.l + w - pad.r) / 2, (pad.t + h - pad.b) / 2)}><Plus size={16} /></button>
        <button aria-label="그래프 축소" title="축소" disabled={!zoom} onClick={() => move(1.5, (pad.l + w - pad.r) / 2, (pad.t + h - pad.b) / 2)}><Minus size={16} /></button>
        <button aria-label="그래프 전체 보기" title="전체 보기" disabled={!zoom} onClick={() => setZoomed(null)}><Maximize size={15} /></button>
      </div></div>
      <div className="plot" ref={ref}
        style={{ cursor: hand ? 'grab' : undefined }} onContextMenu={e => e.preventDefault()}
        onPointerDown={e => {
          if (!d) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const [x, y] = at(e)
          fingers.current.set(e.pointerId, { x, y })
          setTip(null)
          // 두 손가락이 닿으면 고르던 것을 그만두고 확대로 바꾼다. 손을 모두 뗄 때까지 고르기로 돌아가지 않는다.
          if (fingers.current.size > 1) { act.current = 'pinch'; setBox(null) }
          else if (hand || e.button) act.current = 'pan'
          else { act.current = 'pick'; setBox([x, y, x, y]) }
        }}
        onPointerMove={e => {
          if (!d) return
          const [x, y] = at(e)
          const was = fingers.current.get(e.pointerId)
          if (was && act.current === 'pan') { fingers.current.set(e.pointerId, { x, y }); return move(1, x, y, x - was.x, y - was.y) }
          if (was && act.current === 'pinch') {
            const rest = [...fingers.current].find(([k]) => k !== e.pointerId)?.[1]
            fingers.current.set(e.pointerId, { x, y })
            if (!rest) return
            const gap = (q: { x: number; y: number }) => Math.max(20, Math.hypot(q.x - rest.x, q.y - rest.y))
            return move(gap(was) / gap({ x, y }), (x + rest.x) / 2, (y + rest.y) / 2, (x - was.x) / 2, (y - was.y) / 2)
          }
          if (box) return setBox([box[0], box[1], x, y])
          let bi = -1, bd = 144
          for (const i of d.ok) { const q = (d.px[i] - x) ** 2 + (d.py[i] - y) ** 2; if (q < bd) { bd = q; bi = i } }
          setTip(bi < 0 ? null : { x: d.px[bi], y: d.py[bi], i: bi })
        }}
        onPointerUp={e => {
          fingers.current.delete(e.pointerId)
          const did = act.current
          if (!fingers.current.size) act.current = ''
          if (did !== 'pick' || !box || !d) return
          const [x0, x1] = [Math.min(box[0], box[2]), Math.max(box[0], box[2])], [y0, y1] = [Math.min(box[1], box[3]), Math.max(box[1], box[3])]
          setBox(null)
          const small = x1 - x0 < 5 && y1 - y0 < 5
          let hit: number[]
          if (small) {
            let bi = -1, bd = 144
            for (const i of d.ok) { const q = (d.px[i] - x0) ** 2 + (d.py[i] - y0) ** 2; if (q < bd) { bd = q; bi = i } }
            hit = bi < 0 ? [] : [t.ids[bi]]
          } else hit = d.ok.filter(i => d.px[i] >= x0 && d.px[i] <= x1 && d.py[i] >= y0 && d.py[i] <= y1).map(i => t.ids[i])
          const tap = small && e.pointerType === 'touch'
          const next = tap && hit.length && s.sel.includes(hit[0]) ? s.sel.filter((v: number) => v !== hit[0]) : e.shiftKey || (tap && hit.length) ? [...new Set([...s.sel, ...hit])] : hit
          if (next.length || s.sel.length) set({ sel: next })
        }}
        onPointerCancel={e => { fingers.current.delete(e.pointerId); if (!fingers.current.size) act.current = ''; setBox(null) }} onPointerLeave={() => setTip(null)}>
        {d && <svg width={w} height={h} aria-label={`${cx.name}과 ${cy.name}의 산점도`} role="img">{split ? <><SplitAxes panels={d.panels} frame={d.frame} w={w} h={h} x={cx.name} y={cy.name} xt={d.xt} yt={d.yt} />{d.panels.map(p => <PanelName key={p.k} p={p} name={split.names[p.k]} n={d.counts[p.k]} />)}</> : <Axes w={w} h={h} x={cx.name} y={cy.name} {...d} />}</svg>}
        <canvas ref={canvas} style={{ width: w, height: h }} />
        <svg width={w} height={h} className="over">
          {d && (lines.length > 0 || aim) && <>{d.panels.map(p => <clipPath key={p.k} id={`c${id}-${p.k}`}><rect x={p.l} y={p.t} width={Math.max(0, p.r - p.l)} height={Math.max(0, p.b - p.t)} /></clipPath>)}
            {lines.map(l => {
              const f = (v: number) => l.intercept + l.slope * v, up = lines.find(o => o.at === l.at)!.slope > 0, p = d.panels[l.at], q = d.frames[l.at], k = l.k
              if (!p) return null
              return <g key={`${l.at}/${l.name}`}><line className="trend" style={l.paint ? { stroke: l.paint } : undefined} clipPath={`url(#c${id}-${l.at})`} x1={p.l} x2={p.r} y1={q.ys(f(d.ex[0]))} y2={q.ys(f(d.ex[1]))} />
                {k < (split ? Math.min(3, (p.b - p.t) / 50) : 5) && <text className="r" style={l.paint ? { fill: l.paint } : undefined} x={up ? p.l + 8 : p.r - 6} y={p.t + 16 + k * 18} textAnchor={up ? 'start' : 'end'}>{l.name} r = {l.r.toFixed(2)}</text>}</g>
            })}
            {aim && d.panels.map(p => <AimLine key={p.k} clip={`c${id}-${p.k}`} aim={aim} d={d.frames[p.k]} only={split ? i => split.code[i] === p.k : undefined} versus={!!s.versus} square={!!s.square} set={l => tweak({ aim: { ...l, axes } })} />)}</>}
          {box && <rect className="lasso" x={Math.min(box[0], box[2])} y={Math.min(box[1], box[3])} width={Math.abs(box[2] - box[0])} height={Math.abs(box[3] - box[1])} />}
        </svg>
        {tip && <div className="tipbox" style={{ left: Math.min(tip.x + 12, w - 170), top: Math.max(4, Math.min(tip.y - 12, h - 96)) }}>
          <b>{t.ids[tip.i] + 1}번 행</b>{[...new Set([cx, cy, ...(color ? [color] : []), ...(split ? [split.col] : [])])].map(c => <span key={c.name}>{c.name} <em>{c.kind === 'num' ? fmt(c.num[tip.i]) : cell(c, tip.i) || '비어 있음'}</em></span>)}
        </div>}
      </div>
      {aim && <AimPanel aim={aim} x={cx.name} y={cy.name} versus={!!s.versus} square={!!s.square} set={p => { growWindow(id, tallFor('scatter', { ...s, ...p })); set(p) }} tweak={tweak} />}
      </div></div>
      <footer>{s.sel.length ? <><b>{s.sel.length.toLocaleString()}개 선택</b><button onClick={() => set({ sel: [] })}>선택 지우기</button></> : <><span className="by-mouse">끌어서 점을 고르면 다음 위젯으로 보낼 수 있어요. Shift를 누르면 더해집니다.</span><span className="by-touch">끌거나 눌러서 점을 고르고, 두 손가락으로 확대하세요.</span></>}
        {gone > 0 && <span>비어 있는 값이 있는 {gone}행은 뺐어요.</span>}</footer>
    </div>
  )
}

function mix(t: number) {
  const a = [169, 211, 255], b = [18, 63, 122]
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`
}

export function DistView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [focus, setFocus] = useState<number | null>(null)
  const usable = t.cols.filter(c => c.kind !== 'text')
  const tg = target(t)
  const best = useMemo(() => telling(t), [t])
  const c = byName(t, s.col) ?? best[0] ?? usable[0]
  const by = s.by === '' ? undefined : byName(t, s.by) ?? (tg?.kind === 'cat' && tg !== c ? tg : undefined)
  const hot = useLinked(t)
  const split = useMemo(() => panelsOf(t, s.split), [t, s.split])
  const held = useHeld(`${c?.name}`, useMemo(() => (c?.kind === 'num' ? extent(c.num) : [0, 1]), [c]))
  /** 그래프마다의 막대. 나란히 볼 때도 구간과 세로 눈금은 모두 같다. */
  const sets = useMemo(() => {
    if (!c) return []
    const K = by ? by.cats.length + 1 : 1, P = split?.names.length ?? 1
    const put = (i: number) => (by ? (Number.isNaN(by.num[i]) ? K - 1 : by.num[i]) : 0)
    const step = c.kind === 'num' ? binWidth(held[0], held[1], s.bins) : 1
    const lo = Math.floor(held[0] / step + 1e-9) * step
    const n = c.kind === 'cat' ? c.cats.length : Math.max(1, Math.floor((held[1] - lo) / step + 1e-9) + 1)
    return Array.from({ length: P }, (_, p) => {
      const b = Array.from({ length: n }, (_, k) => ({ name: c.kind === 'cat' ? c.cats[k] : `${fmt(lo + k * step)} ~ ${fmt(lo + (k + 1) * step)}`, lo: lo + k * step, hi: lo + (k + 1) * step, parts: new Array<number>(K).fill(0), hot: new Array<number>(K).fill(0), rows: [] as number[] }))
      const vals: number[] = []
      for (let i = 0; i < t.n; i++) {
        if (Number.isNaN(c.num[i]) || (split && split.code[i] !== p)) continue
        const q = b[c.kind === 'cat' ? c.num[i] : Math.min(n - 1, Math.floor((c.num[i] - lo) / step + 1e-9))]
        q.parts[put(i)]++; q.rows.push(i); vals.push(c.num[i])
        if (hot?.has(t.ids[i])) q.hot[put(i)]++
      }
      if (s.cum && c.kind === 'num') for (let k = 1; k < n; k++) { b[k].parts = b[k].parts.map((v, j) => v + b[k - 1].parts[j]); b[k].hot = b[k].hot.map((v, j) => v + b[k - 1].hot[j]) }
      const m = mean(vals), dev = sd(vals, m)
      const curve = s.curve && c.kind === 'num' && dev > 0 ? Array.from({ length: 121 }, (_, i) => {
        const f = i / 120, x = lo + f * n * step, u = (x - m) / dev
        return [f, vals.length * (s.cum ? normalCdf(u) : (step * Math.exp(-u * u / 2)) / (dev * 2.506628))]
      }) : []
      return { bars: b, curve, n: vals.length }
    })
  }, [c, by, split, held, s.bins, s.cum, s.curve, t, hot])
  const dots = !!s.dots && c?.kind === 'num' && t.n <= MOST
  if (!c) return <div className="empty"><p>그릴 수 있는 열이 없어요.</p></div>
  const vals = c.kind === 'num' ? present(c.num) : []
  const top = Math.max(1, ...sets.flatMap(d => [...d.curve.map(p => p[1]), ...d.bars.map(b => b.parts.reduce((x, y) => x + y, 0))]))
  const panels: Panel[] = split ? layout(split.names.length, w, h, pad) : [{ k: 0, l: pad.l, r: w - pad.r, t: pad.t, b: h - pad.b, left: true, low: true }]
  const pw = panels[0].r - panels[0].l, ph = panels[0].b - panels[0].t
  const yt = ticks(0, top * 1.05, split ? Math.max(2, ph / 45) : h / 60).filter(Number.isInteger)
  const bw = pw / sets[0].bars.length
  const every = Math.max(1, Math.ceil(46 / bw))
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="변수" value={c.name} options={usable.map(c => c.name)} onChange={col => set({ col })} />
        <Pick label="색으로 나누기" value={by?.name ?? ''} none="나누지 않음" options={cats(t).filter(x => x !== c).map(c => c.name)} onChange={by => set({ by })} />
        <SplitPick t={t} value={s.split} onChange={split => { growWindow(id, tallFor('dist', { split })); set({ split }) }} />
        {c.kind === 'num' && <Seg label="보기" value={s.dots ? 'dots' : 'bars'} options={[['bars', '막대'], ['dots', '점']]} onChange={v => set({ dots: v === 'dots' })} />}
        {c.kind === 'num' && !dots && <label className="field"><span>막대 수</span><input type="range" min={4} max={40} value={s.bins} onChange={e => set({ bins: +e.target.value })} /></label>}
        {c.kind === 'num' && !dots && <><label className="check"><input type="checkbox" checked={s.curve} onChange={e => set({ curve: e.target.checked })} />정규분포 곡선</label>
          <label className="check"><input type="checkbox" checked={s.cum} onChange={e => set({ cum: e.target.checked })} />누적</label></>}
      </div>
      {s.dots && !dots && c.kind === 'num' && <p className="hint">점은 {MOST.toLocaleString()}행까지 그릴 수 있어서 막대로 보여요. 앞에 [데이터 샘플러]를 이어 줄여 보세요.</p>}
      {by && <Legend col={by} on={setFocus} off={focus} />}
      {dots ? <DotPanels id={id} t={t} c={c} by={by} split={split} focus={focus} /> : null}
      <div className="plot" ref={ref} style={dots ? { display: 'none' } : undefined}>
        {w > 120 && h > 100 && <svg width={w} height={h} role="img" aria-label={`${c.name}의 분포`}>
          <g className="axes">
            <text className="name" x={(pad.l + w - pad.r) / 2} y={h - 8} textAnchor="middle">{c.name}</text>
            <text className="name" transform={`translate(18 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle">행 수</text>
          </g>
          {panels.map(p => {
            const { bars, curve, n } = sets[p.k], ys = (v: number) => p.b - (v / (top * 1.05)) * (p.b - p.t)
            return <g key={p.k}>
              {split && <PanelName p={p} name={split.names[p.k]} n={n} />}
              <g className="axes">
                {split && <rect className="panel-box" x={p.l} y={p.t} width={Math.max(0, pw)} height={Math.max(0, ph)} />}
                {yt.map(v => <g key={v}><line x1={p.l} x2={p.r} y1={ys(v)} y2={ys(v)} />{p.left && <text x={p.l - 8} y={ys(v) + 4} textAnchor="end">{v}</text>}</g>)}
                {p.low && bars.map((b, k) => c.kind === 'cat'
                  ? <text key={k} x={p.l + (k + 0.5) * bw} y={p.b + 17} textAnchor="middle">{b.name.length * 13 > bw ? b.name.slice(0, Math.max(1, Math.floor(bw / 13) - 1)) + '…' : b.name}</text>
                  : k % every === 0 && <text key={k} x={p.l + k * bw} y={p.b + 17} textAnchor="middle">{fmt(b.lo)}</text>)}
              </g>
              {bars.map((b, k) => {
                let sum = 0
                const gap = c.kind === 'cat' ? bw * 0.14 : Math.min(1, bw * 0.1)
                return <g key={k} className="pickable" onClick={e => pickRows(id, t, b.rows, e.shiftKey)}><rect x={p.l + k * bw} y={p.t} width={Math.max(0, bw)} height={Math.max(0, ph)} fill="none" pointerEvents="all" />{b.parts.map((v, j) => {
                  if (!v) return null
                  const y1 = ys(sum), y0 = ys(sum + v)
                  sum += v
                  const part = b.hot[j], fill = by ? (j === by.cats.length ? '#b6bcc8' : paint(j)) : '#2e86de'
                  return <Fragment key={j}><rect x={p.l + k * bw + gap} width={Math.max(1, bw - gap * 2)} y={y0} height={Math.max(0.5, y1 - y0 - (by ? 1 : 0))} fill={fill} opacity={(focus !== null && focus !== j) || hot ? 0.25 : 1}><title>{`${split ? `${split.names[p.k]}, ` : ''}${b.name}${by ? `, ${by.cats[j] ?? '비어 있음'}` : ''}: ${v}행`}</title></rect>
                    {part > 0 && <rect className="part" x={p.l + k * bw + gap} width={Math.max(1, bw - gap * 2)} y={ys(sum - v + part)} height={Math.max(1, y1 - ys(sum - v + part) - (by && part === v ? 1 : 0))} fill={fill} pointerEvents="none" />}</Fragment>
                })}</g>
              })}
              {curve.length > 0 && <path className="curve" d={'M' + curve.map(([f, v]) => `${(p.l + f * pw).toFixed(1)} ${ys(v).toFixed(1)}`).join('L')} />}
            </g>
          })}
        </svg>}
      </div>
      {!dots && <footer>{vals.length > 0 ? <span>평균 <b>{fmt(mean(vals))}</b> · 중앙값 <b>{fmt(quantile([...vals].sort((a, b) => a - b), 0.5))}</b> · 표준편차 <b>{fmt(sd(vals))}</b> · 비어 있는 값 {t.n - vals.length}개</span> : <span>범주 {c.cats.length}종류</span>}<span className="by-mouse">막대를 누르면 그 행들을 다른 창에서도 강조해요.</span></footer>}
    </div>
  )
}
/** 표준정규분포의 누적확률(Abramowitz-Stegun 26.2.17, 오차 1e-7 이하). */
function normalCdf(u: number) {
  const k = 1 / (1 + 0.2316419 * Math.abs(u))
  const p = 0.39894228 * Math.exp(-u * u / 2) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))))
  return u > 0 ? 1 - p : p
}
function binWidth(a: number, z: number, n: number) {
  if (!(z > a)) return 1
  const raw = (z - a) / n
  const p = 10 ** Math.floor(Math.log10(raw))
  return p * [1, 2, 2.5, 5, 10].reduce((b, m) => (Math.abs(m * p - raw) < Math.abs(b * p - raw) ? m : b), 1)
}

export function BoxView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const tg = target(t)
  const best = useMemo(() => telling(t), [t])
  const v: Column | undefined = byName(t, s.value) ?? best[0] ?? nums(t)[0]
  const g = s.group === '' ? undefined : byName(t, s.group) ?? (tg?.kind === 'cat' ? tg : features(t).find(c => c.kind === 'cat'))
  const hot = useLinked(t)
  const rows = useMemo(() => {
    if (!v) return []
    const make = (name: string, k: number, test: (i: number) => boolean) => {
      const x: number[] = []
      for (let i = 0; i < t.n; i++) if (!Number.isNaN(v.num[i]) && test(i)) x.push(v.num[i])
      if (!x.length) return []
      x.sort((a, b) => a - b)
      const [q1, q2, q3] = [quantile(x, 0.25), quantile(x, 0.5), quantile(x, 0.75)]
      const lo = x.find(a => a >= q1 - 1.5 * (q3 - q1))!, hi = x.findLast(a => a <= q3 + 1.5 * (q3 - q1))!
      return [{ name, k, n: x.length, q1, q2, q3, lo, hi, m: mean(x), out: x.filter(a => a < lo || a > hi) }]
    }
    const all = g ? g.cats.flatMap((c, k) => make(c, k, i => g.num[i] === k)) : make('전체', 0, () => true)
    return s.sort ? all.sort((a, b) => b.q2 - a.q2) : all
  }, [t, v, g, s.sort])
  const held = useHeld(`${v?.name}`, useMemo(() => (v ? extent(v.num) : [0, 1]), [v]))
  if (!v) return <div className="empty"><p>숫자로 된 열이 있어야 그릴 수 있어요.</p></div>
  const L = Math.min(150, 24 + Math.max(24, ...rows.map(r => [...r.name].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 13 : 7.5), 0))))
  const e = roomy(held, 0.04)
  const xs = (x: number) => L + ((x - e[0]) / (e[1] - e[0])) * (w - L - 20)
  const rh = Math.max(46, Math.min(96, (h - 60) / Math.max(1, rows.length)))
  const H = Math.max(h - 1, rows.length * rh + 58)
  const base = 8 + rows.length * rh
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="변수" value={v.name} options={nums(t).map(c => c.name)} onChange={value => set({ value })} />
        <Pick label="집단" value={g?.name ?? ''} none="나누지 않음" options={cats(t).map(c => c.name)} onChange={group => set({ group })} />
        {g && <label className="check"><input type="checkbox" checked={!!s.sort} onChange={e => set({ sort: e.target.checked })} />중앙값 순서로</label>}
      </div>
      <div className="plot scroll" ref={ref}>
        {w > 200 && <svg width={w} height={H} role="img" aria-label={`${v.name}의 상자 그림`}>
          <g className="axes">{ticks(e[0], e[1], w / 90).map(x => <g key={x}><line x1={xs(x)} x2={xs(x)} y1={8} y2={base} /><text x={xs(x)} y={base + 18} textAnchor="middle">{fmt(x)}</text></g>)}
            <text className="name" x={(L + w) / 2} y={base + 40} textAnchor="middle">{v.name}</text></g>
          {rows.map((r, i) => {
            const y = 8 + (i + 0.5) * rh, b = Math.min(20, rh * 0.28), c = g ? paint(r.k) : '#2e86de'
            const mine = (i: number) => !Number.isNaN(v.num[i]) && (!g || g.num[i] === r.k)
            return <g key={r.name} className="pickable" stroke={c} strokeWidth="2" opacity={hot ? 0.75 : 1} onClick={e => pickRows(id, t, Array.from({ length: t.n }, (_, i) => i).filter(mine), e.shiftKey)}><title>{`${r.name} ${r.n}행\n중앙값 ${fmt(r.q2)}, 평균 ${fmt(r.m)}\n가운데 절반 ${fmt(r.q1)} ~ ${fmt(r.q3)}`}</title>
              <rect x="0" y={y - rh / 2} width={w} height={rh} fill="none" stroke="none" pointerEvents="all" />
              <text className="label" x={L - 12} y={y + 5} textAnchor="end" stroke="none">{r.name}</text>
              <path d={`M${xs(r.lo)} ${y}H${xs(r.q1)}M${xs(r.q3)} ${y}H${xs(r.hi)}M${xs(r.lo)} ${y - 7}v14M${xs(r.hi)} ${y - 7}v14`} />
              <rect x={xs(r.q1)} y={y - b} width={Math.max(1, xs(r.q3) - xs(r.q1))} height={b * 2} rx="4" fill={c} fillOpacity="0.2" />
              <path d={`M${xs(r.q2)} ${y - b}v${b * 2}`} strokeWidth="4" />
              <circle cx={xs(r.m)} cy={y} r="4" fill="#fff" />
              {r.out.map((o, k) => <circle key={k} cx={xs(o)} cy={y} r="3" fill={c} stroke="none" opacity="0.65" />)}
              <text className="val" x={xs(r.q2)} y={y - b - 5} textAnchor="middle" stroke="none">{fmt(r.q2)}</text>
              {hot && <Spots list={Array.from({ length: t.n }, (_, i) => i).filter(i => hot.has(t.ids[i]) && mine(i)).map(i => ({ key: i, x: xs(v.num[i]), y: y + (rng(t.ids[i] + 1)() - 0.5) * b * 1.5 }))} />}
            </g>
          })}
        </svg>}
      </div>
      <footer><span>굵은 선은 중앙값, 흰 점은 평균, 상자는 가운데 절반입니다. 멀리 떨어진 점은 이상치예요.</span></footer>
    </div>
  )
}
