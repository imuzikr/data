import { useEffect, useMemo, useRef, useState } from 'react'
import { cell, features, fmt, target, type Column, type Table } from '../core/table'
import { extent, linreg, mean, present, quantile, rng, sd, ticks } from '../core/stats'
import { Legend, Pick, byName, cats, names, nums, paint, ramp, telling, useSet, useSize, type ViewProps } from './parts'

const pad = { l: 56, r: 16, t: 12, b: 44 }
const roomy = ([a, b]: [number, number], k = 0.05): [number, number] => (b > a ? [a - (b - a) * k, b + (b - a) * k] : [a - 1, b + 1])

function Axes({ w, h, x, y, xs, ys, xt, yt }: { w: number; h: number; x: string; y: string; xs: (v: number) => number; ys: (v: number) => number; xt: number[]; yt: number[] }) {
  return (
    <g className="axes">
      {xt.map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={pad.t} y2={h - pad.b} /><text x={xs(v)} y={h - pad.b + 17} textAnchor="middle">{fmt(v)}</text></g>)}
      {yt.map(v => <g key={v}><line x1={pad.l} x2={w - pad.r} y1={ys(v)} y2={ys(v)} /><text x={pad.l - 8} y={ys(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
      <text className="name" x={(pad.l + w - pad.r) / 2} y={h - 8} textAnchor="middle">{x}</text>
      <text className="name" transform={`translate(18 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle">{y}</text>
    </g>
  )
}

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
  const size = byName(t, s.size), label = byName(t, s.label)
  const [more, setMore] = useState(!!(s.size || s.label || s.jitter))
  const d = useMemo(() => {
    if (!cx || !cy || w < 120 || h < 120) return null
    const ex = roomy(extent(cx.num)), ey = roomy(extent(cy.num))
    const xs = (v: number) => pad.l + ((v - ex[0]) / (ex[1] - ex[0])) * (w - pad.l - pad.r)
    const ys = (v: number) => h - pad.b - ((v - ey[0]) / (ey[1] - ey[0])) * (h - pad.t - pad.b)
    const px = new Float32Array(t.n), py = new Float32Array(t.n)
    const ok: number[] = []
    for (let i = 0; i < t.n; i++) { px[i] = xs(cx.num[i]); py[i] = ys(cy.num[i]); if (s.jitter) { const r = rng(t.ids[i] * 7919 + 1); px[i] += (r() - 0.5) * 18; py[i] += (r() - 0.5) * 18 } if (!Number.isNaN(px[i]) && !Number.isNaN(py[i])) ok.push(i) }
    return { ex, ey, xs, ys, px, py, ok, xt: ticks(ex[0], ex[1], w / 90), yt: ticks(ey[0], ey[1], h / 60) }
  }, [cx, cy, w, h, t, s.jitter])
  const line = useMemo(() => (s.line && d && d.ok.length > 2 ? linreg(d.ok.map(i => cx.num[i]), d.ok.map(i => cy.num[i])) : null), [s.line, d, cx, cy])
  useEffect(() => {
    if (!d) return
    const c = canvas.current!
    const k = devicePixelRatio || 1
    c.width = w * k; c.height = h * k
    const g = c.getContext('2d')!
    g.scale(k, k)
    const sel = new Set<number>(s.sel)
    const range = color?.kind === 'num' ? extent(color.num) : null
    const r = t.n > 5000 ? 2.4 : t.n > 1000 ? 3.4 : 5
    const sr = size ? extent(size.num) : null
    const radius = (i: number) => { if (!sr) return r; const v = size!.num[i]; return Number.isNaN(v) ? 2 : 2.5 + 8.5 * Math.sqrt((v - sr[0]) / (sr[1] - sr[0] || 1)) }
    // color-mix는 캔버스마다 지원이 달라 숫자 색은 미리 계산해 둔 단계로 칠한다.
    const steps = Array.from({ length: 21 }, (_, i) => mix(i / 20))
    const pass = (chosen: boolean) => {
      for (const i of d.ok) {
        const on = !sel.size || sel.has(t.ids[i])
        if (sel.size ? on !== chosen : chosen) continue
        const v = color ? color.num[i] : 0
        g.fillStyle = !color ? '#2e86de' : range ? (Number.isNaN(v) ? '#c9ccd3' : steps[Math.round(((v - range[0]) / (range[1] - range[0] || 1)) * 20)]) : paint(v)
        g.globalAlpha = (sel.size && !on) || (focus !== null && color?.kind === 'cat' && v !== focus) ? 0.13 : t.n > 5000 ? 0.5 : 0.8
        g.beginPath(); g.arc(d.px[i], d.py[i], radius(i), 0, 6.2832); g.fill()
        if (chosen) { g.globalAlpha = 1; g.lineWidth = 1.5; g.strokeStyle = '#1f2547'; g.stroke() }
      }
    }
    pass(false); pass(true)
    if (label) {
      // 글자가 겹쳐 읽을 수 없게 되지 않도록, 점이 많으면 고른 점에만 이름을 붙인다.
      const who = sel.size ? d.ok.filter(i => sel.has(t.ids[i])) : d.ok.length <= 80 ? d.ok : []
      g.globalAlpha = 1; g.font = '600 12px "Pretendard Variable", sans-serif'; g.textBaseline = 'middle'
      for (const i of who.slice(0, 200)) { const s = cell(label, i); g.lineWidth = 3.5; g.strokeStyle = '#fff'; g.strokeText(s, d.px[i] + radius(i) + 4, d.py[i]); g.fillStyle = '#1f2547'; g.fillText(s, d.px[i] + radius(i) + 4, d.py[i]) }
    }
  }, [d, color, size, label, s.sel, focus, t, w, h])
  if (!cx || !cy) return <div className="empty"><p>숫자로 된 열이 두 개 이상 있어야 그릴 수 있어요.</p></div>
  const at = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const }
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="가로축" value={cx.name} options={list.map(c => c.name)} onChange={x => set({ x })} />
        <button className="swap" title="축 바꾸기" aria-label="가로축과 세로축 바꾸기" onClick={() => set({ x: cy.name, y: cx.name })}>⇄</button>
        <Pick label="세로축" value={cy.name} options={list.map(c => c.name)} onChange={y => set({ y })} />
        <Pick label="색" value={color?.name ?? ''} none="한 가지 색" options={names(t, c => c.kind !== 'text')} onChange={color => set({ color })} />
        <label className="check"><input type="checkbox" checked={!!s.line} onChange={e => set({ line: e.target.checked })} />추세선</label>
        <button className="ghost more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? '접기' : '더 꾸미기'}</button>
        {more && <div className="controls bare">
          <Pick label="크기" value={size?.name ?? ''} none="모두 같게" options={list.map(c => c.name)} onChange={size => set({ size })} />
          <Pick label="이름표" value={label?.name ?? ''} none="붙이지 않음" options={names(t)} onChange={label => set({ label })} />
          <label className="check"><input type="checkbox" checked={!!s.jitter} onChange={e => set({ jitter: e.target.checked })} />겹친 점 흩기</label>
        </div>}
      </div>
      {more && label && !s.sel.length && d && d.ok.length > 80 && <p className="hint">점이 많아서, 끌어서 고른 점에만 이름표를 붙입니다.</p>}
      {color?.kind === 'cat' && <Legend col={color} on={setFocus} off={focus} />}
      {color?.kind === 'num' && <div className="scale"><span>{fmt(extent(color.num)[0])}</span><i style={{ background: `linear-gradient(90deg, ${ramp(0)}, ${ramp(1)})` }} /><span>{fmt(extent(color.num)[1])}</span></div>}
      <div className="plot" ref={ref}
        onPointerDown={e => { if (e.button || !d) return; e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = at(e); setBox([x, y, x, y]); setTip(null) }}
        onPointerMove={e => {
          if (!d) return
          const [x, y] = at(e)
          if (box) return setBox([box[0], box[1], x, y])
          let bi = -1, bd = 144
          for (const i of d.ok) { const q = (d.px[i] - x) ** 2 + (d.py[i] - y) ** 2; if (q < bd) { bd = q; bi = i } }
          setTip(bi < 0 ? null : { x: d.px[bi], y: d.py[bi], i: bi })
        }}
        onPointerUp={e => {
          if (!box || !d) return
          const [x0, x1] = [Math.min(box[0], box[2]), Math.max(box[0], box[2])], [y0, y1] = [Math.min(box[1], box[3]), Math.max(box[1], box[3])]
          setBox(null)
          const small = x1 - x0 < 5 && y1 - y0 < 5
          let hit: number[]
          if (small) {
            let bi = -1, bd = 144
            for (const i of d.ok) { const q = (d.px[i] - x0) ** 2 + (d.py[i] - y0) ** 2; if (q < bd) { bd = q; bi = i } }
            hit = bi < 0 ? [] : [t.ids[bi]]
          } else hit = d.ok.filter(i => d.px[i] >= x0 && d.px[i] <= x1 && d.py[i] >= y0 && d.py[i] <= y1).map(i => t.ids[i])
          const next = e.shiftKey ? [...new Set([...s.sel, ...hit])] : hit
          if (next.length || s.sel.length) set({ sel: next })
        }}
        onPointerCancel={() => setBox(null)} onPointerLeave={() => setTip(null)}>
        {d && <svg width={w} height={h} aria-label={`${cx.name}과 ${cy.name}의 산점도`} role="img"><Axes w={w} h={h} x={cx.name} y={cy.name} {...d} /></svg>}
        <canvas ref={canvas} style={{ width: w, height: h }} />
        <svg width={w} height={h} className="over">
          {line && d && (() => {
            const f = (v: number) => line.intercept + line.slope * v
            return <><clipPath id={`c${id}`}><rect x={pad.l} y={pad.t} width={Math.max(0, w - pad.l - pad.r)} height={Math.max(0, h - pad.t - pad.b)} /></clipPath>
              <line className="trend" clipPath={`url(#c${id})`} x1={d.xs(d.ex[0])} x2={d.xs(d.ex[1])} y1={d.ys(f(d.ex[0]))} y2={d.ys(f(d.ex[1]))} />
              <text className="r" x={line.slope > 0 ? pad.l + 8 : w - pad.r - 6} y={pad.t + 16} textAnchor={line.slope > 0 ? 'start' : 'end'}>상관계수 r = {line.r.toFixed(2)}</text></>
          })()}
          {box && <rect className="lasso" x={Math.min(box[0], box[2])} y={Math.min(box[1], box[3])} width={Math.abs(box[2] - box[0])} height={Math.abs(box[3] - box[1])} />}
        </svg>
        {tip && <div className="tipbox" style={{ left: Math.min(tip.x + 12, w - 170), top: Math.max(4, Math.min(tip.y - 12, h - 96)) }}>
          <b>{t.ids[tip.i] + 1}번 행</b>{[cx, cy, ...(color && color !== cx && color !== cy ? [color] : [])].map(c => <span key={c.name}>{c.name} <em>{c.kind === 'cat' ? c.cats[c.num[tip.i]] ?? '비어 있음' : fmt(c.num[tip.i])}</em></span>)}
        </div>}
      </div>
      <footer>{s.sel.length ? <><b>{s.sel.length.toLocaleString()}개 선택</b><button onClick={() => set({ sel: [] })}>선택 지우기</button></> : <span>끌어서 점을 고르면 다음 위젯으로 보낼 수 있어요. Shift를 누르면 더해집니다.</span>}
        {d && d.ok.length < t.n && <span>비어 있는 값이 있는 {t.n - d.ok.length}행은 뺐어요.</span>}</footer>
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
  const bars = useMemo(() => {
    if (!c) return []
    const K = by ? by.cats.length + 1 : 1
    const put = (i: number) => (by ? (Number.isNaN(by.num[i]) ? K - 1 : by.num[i]) : 0)
    if (c.kind === 'cat') {
      const b = c.cats.map(name => ({ name, lo: 0, hi: 0, parts: new Array<number>(K).fill(0) }))
      for (let i = 0; i < t.n; i++) if (!Number.isNaN(c.num[i])) b[c.num[i]].parts[put(i)]++
      return b
    }
    const [a, z] = extent(c.num)
    const step = binWidth(a, z, s.bins)
    const lo = Math.floor(a / step + 1e-9) * step
    const n = Math.max(1, Math.floor((z - lo) / step + 1e-9) + 1)
    const b = Array.from({ length: n }, (_, k) => ({ name: `${fmt(lo + k * step)} ~ ${fmt(lo + (k + 1) * step)}`, lo: lo + k * step, hi: lo + (k + 1) * step, parts: new Array<number>(K).fill(0) }))
    for (let i = 0; i < t.n; i++) if (!Number.isNaN(c.num[i])) b[Math.min(n - 1, Math.floor((c.num[i] - lo) / step + 1e-9))].parts[put(i)]++
    if (s.cum) for (let k = 1; k < n; k++) b[k].parts = b[k].parts.map((v, j) => v + b[k - 1].parts[j])
    return b
  }, [c, by, s.bins, s.cum, t])
  if (!c) return <div className="empty"><p>그릴 수 있는 열이 없어요.</p></div>
  const vals = c.kind === 'num' ? present(c.num) : []
  const m = mean(vals), dev = sd(vals, m)
  const curve = s.curve && c.kind === 'num' && dev > 0 ? Array.from({ length: 121 }, (_, i) => {
    const f = i / 120, x = bars[0].lo + f * (bars[bars.length - 1].hi - bars[0].lo), u = (x - m) / dev
    return [f, vals.length * (s.cum ? normalCdf(u) : ((bars[0].hi - bars[0].lo) * Math.exp(-u * u / 2)) / (dev * 2.506628))]
  }) : []
  const top = Math.max(1, ...curve.map(p => p[1]), ...bars.map(b => b.parts.reduce((x, y) => x + y, 0)))
  const yt = ticks(0, top * 1.05, h / 60).filter(Number.isInteger)
  const ys = (v: number) => h - pad.b - (v / (top * 1.05)) * (h - pad.t - pad.b)
  const bw = (w - pad.l - pad.r) / bars.length
  const every = Math.max(1, Math.ceil(46 / bw))
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="변수" value={c.name} options={usable.map(c => c.name)} onChange={col => set({ col })} />
        <Pick label="나눠 보기" value={by?.name ?? ''} none="나누지 않음" options={cats(t).filter(x => x !== c).map(c => c.name)} onChange={by => set({ by })} />
        {c.kind === 'num' && <label className="field"><span>막대 수</span><input type="range" min={4} max={40} value={s.bins} onChange={e => set({ bins: +e.target.value })} /></label>}
        {c.kind === 'num' && <><label className="check"><input type="checkbox" checked={s.curve} onChange={e => set({ curve: e.target.checked })} />정규분포 곡선</label>
          <label className="check"><input type="checkbox" checked={s.cum} onChange={e => set({ cum: e.target.checked })} />누적</label></>}
      </div>
      {by && <Legend col={by} on={setFocus} off={focus} />}
      <div className="plot" ref={ref}>
        {w > 120 && h > 100 && <svg width={w} height={h} role="img" aria-label={`${c.name}의 분포`}>
          <g className="axes">
            {yt.map(v => <g key={v}><line x1={pad.l} x2={w - pad.r} y1={ys(v)} y2={ys(v)} /><text x={pad.l - 8} y={ys(v) + 4} textAnchor="end">{v}</text></g>)}
            {bars.map((b, k) => c.kind === 'cat'
              ? <text key={k} x={pad.l + (k + 0.5) * bw} y={h - pad.b + 17} textAnchor="middle">{b.name.length * 13 > bw ? b.name.slice(0, Math.max(1, Math.floor(bw / 13) - 1)) + '…' : b.name}</text>
              : k % every === 0 && <text key={k} x={pad.l + k * bw} y={h - pad.b + 17} textAnchor="middle">{fmt(b.lo)}</text>)}
            <text className="name" x={(pad.l + w - pad.r) / 2} y={h - 8} textAnchor="middle">{c.name}</text>
            <text className="name" transform={`translate(18 ${(pad.t + h - pad.b) / 2}) rotate(-90)`} textAnchor="middle">행 수</text>
          </g>
          {bars.map((b, k) => {
            let sum = 0
            const gap = c.kind === 'cat' ? bw * 0.14 : Math.min(1, bw * 0.1)
            return <g key={k}>{b.parts.map((v, j) => {
              if (!v) return null
              const y1 = ys(sum), y0 = ys(sum + v)
              sum += v
              return <rect key={j} x={pad.l + k * bw + gap} width={Math.max(1, bw - gap * 2)} y={y0} height={Math.max(0.5, y1 - y0 - (by ? 1 : 0))} fill={by ? (j === by.cats.length ? '#b6bcc8' : paint(j)) : '#2e86de'} opacity={focus !== null && focus !== j ? 0.2 : 1}><title>{`${b.name}${by ? `, ${by.cats[j] ?? '비어 있음'}` : ''}: ${v}행`}</title></rect>
            })}</g>
          })}
          {curve.length > 0 && <path className="curve" d={'M' + curve.map(([f, v]) => `${(pad.l + f * (w - pad.l - pad.r)).toFixed(1)} ${ys(v).toFixed(1)}`).join('L')} />}
        </svg>}
      </div>
      <footer>{vals.length > 0 ? <span>평균 <b>{fmt(m)}</b> · 중앙값 <b>{fmt(quantile(vals.sort((a, b) => a - b), 0.5))}</b> · 표준편차 <b>{fmt(dev)}</b> · 비어 있는 값 {t.n - vals.length}개</span> : <span>범주 {c.cats.length}종류</span>}</footer>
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
  if (!v) return <div className="empty"><p>숫자로 된 열이 있어야 그릴 수 있어요.</p></div>
  const L = Math.min(150, 24 + Math.max(24, ...rows.map(r => [...r.name].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 13 : 7.5), 0))))
  const e = roomy(extent(v.num), 0.04)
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
            return <g key={r.name} stroke={c} strokeWidth="2"><title>{`${r.name} ${r.n}행\n중앙값 ${fmt(r.q2)}, 평균 ${fmt(r.m)}\n가운데 절반 ${fmt(r.q1)} ~ ${fmt(r.q3)}`}</title>
              <text className="label" x={L - 12} y={y + 5} textAnchor="end" stroke="none">{r.name}</text>
              <path d={`M${xs(r.lo)} ${y}H${xs(r.q1)}M${xs(r.q3)} ${y}H${xs(r.hi)}M${xs(r.lo)} ${y - 7}v14M${xs(r.hi)} ${y - 7}v14`} />
              <rect x={xs(r.q1)} y={y - b} width={Math.max(1, xs(r.q3) - xs(r.q1))} height={b * 2} rx="4" fill={c} fillOpacity="0.2" />
              <path d={`M${xs(r.q2)} ${y - b}v${b * 2}`} strokeWidth="4" />
              <circle cx={xs(r.m)} cy={y} r="4" fill="#fff" />
              {r.out.map((o, k) => <circle key={k} cx={xs(o)} cy={y} r="3" fill={c} stroke="none" opacity="0.65" />)}
              <text className="val" x={xs(r.q2)} y={y - b - 5} textAnchor="middle" stroke="none">{fmt(r.q2)}</text>
            </g>
          })}
        </svg>}
      </div>
      <footer><span>굵은 선은 중앙값, 흰 점은 평균, 상자는 가운데 절반입니다. 멀리 떨어진 점은 이상치예요.</span></footer>
    </div>
  )
}
