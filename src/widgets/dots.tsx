import { useEffect, useMemo, useRef, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { fmt, type Column, type Table } from '../core/table'
import { extent, mean, quantile, sd, ticks } from '../core/stats'
import { pack } from '../core/play'
import { columnsFor, type Panels } from '../core/split'
import { pad } from './charts'
import { paint, pickRows, useLinked, useSize } from './parts'

export const MOST = 1000
const stats = (v: number[]) => ({ mean: mean(v), median: quantile([...v].sort((a, b) => a - b), 0.5), sd: sd(v) })

/** 행마다 점 하나를 쌓은 그림. 점을 끌면 평균과 중앙값이 어떻게 달라지는지 바로 보인다. 데이터는 바꾸지 않는다. */
export function DotPlot({ id, t, c, by, focus, groups, k: me = 0, name }: { id: string; t: Table; c: Column; by?: Column; focus: number | null; groups: number[][]; k?: number; name?: string }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const hot = useLinked(t)
  const [moved, setMoved] = useState<Map<number, number>>(new Map())
  const [held, setHeld] = useState<{ i: number; y: number } | null>(null)
  const press = useRef<{ i: number; x: number; y: number; far: boolean } | null>(null)
  const rows = groups[me]
  useEffect(() => { setMoved(new Map()); setHeld(null) }, [t, c, rows])
  const was = useMemo(() => stats(rows.map(i => c.num[i])), [rows, c])
  const value = (i: number) => moved.get(i) ?? c.num[i]
  const now = moved.size ? stats(rows.map(value)) : was
  const [lo, hi] = useMemo(() => extent(c.num), [c])
  // 점을 멀리 끌 수 있게 양쪽을 넉넉히 비워 둔다.
  const room = (hi - lo || 1) * 0.45, e: [number, number] = [lo - room, hi + room]
  const xs = (v: number) => pad.l / 2 + ((v - e[0]) / (e[1] - e[0])) * (w - pad.l / 2 - pad.r)
  const back = (x: number) => Math.max(e[0], Math.min(e[1], e[0] + ((x - pad.l / 2) / (w - pad.l / 2 - pad.r)) * (e[1] - e[0])))
  const slim = name !== undefined, base = h - (slim ? 24 : pad.b), top = 62
  const ready = w >= 120 && h >= 120
  // 나란히 볼 때 점의 크기가 다르면 높이를 견줄 수 없으므로, 가장 작은 쪽에 맞춘다.
  const size = useMemo(() => (ready ? Math.min(...groups.map(g => pack(g.map(i => xs(c.num[i])), base - top).r)) : 4), [groups, c, w, h])
  const spots = useMemo(() => (ready ? pack(rows.map(i => xs(value(i))), base - top, size) : null), [rows, moved, size, w, h])
  const at = (k: number) => { const i = rows[k]; return held?.i === i ? { x: xs(value(i)), y: held.y } : { x: spots!.x[k], y: base - spots!.y[k] } }
  const near = (x: number, y: number) => {
    let best = -1, d = 26 ** 2
    rows.forEach((_, k) => { const p = at(k), q = (p.x - x) ** 2 + (p.y - y) ** 2; if (q < d) { d = q; best = k } })
    return best < 0 ? -1 : rows[best]
  }
  const place = (ev: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] as const }
  const r = size
  const Mark = ({ v, old, name, cls, row }: { v: number; old: number; name: string; cls: string; row: number }) => {
    const x = xs(v), right = x > w * 0.62, same = Math.abs(v - old) < (hi - lo || 1) * 1e-6
    return <g className={`stat ${cls}`}>
      {!same && <line className="was" x1={xs(old)} x2={xs(old)} y1={top - 14} y2={base} />}
      <line x1={x} x2={x} y1={row - 12} y2={base} />
      <text x={x + (right ? -7 : 7)} y={row} textAnchor={right ? 'end' : 'start'}>{name} {fmt(v)}{moved.size > 0 && <tspan> {same ? '그대로' : `${v > old ? '+' : '−'}${fmt(Math.abs(+(v - old).toPrecision(3)))}`}</tspan>}</text>
    </g>
  }
  return (
    <>
      {slim && <h4>{name} <small>{rows.length.toLocaleString()}행</small>{moved.size > 0 && <button onClick={() => setMoved(new Map())}><Undo2 size={14} /> 제자리로</button>}</h4>}
      <div className="plot dots" ref={ref} style={{ cursor: held ? 'grabbing' : undefined }}
        onPointerDown={ev => {
          if (ev.button || !spots) return
          const [x, y] = place(ev), i = near(x, y)
          if (i < 0) return
          ev.currentTarget.setPointerCapture(ev.pointerId)
          press.current = { i, x, y, far: false }
        }}
        onPointerMove={ev => {
          const p = press.current
          const [x, y] = place(ev)
          if (!p) return void (ref.current!.style.cursor = near(x, y) < 0 ? '' : 'grab')
          if (!p.far && Math.hypot(x - p.x, y - p.y) < 4) return
          p.far = true
          setHeld({ i: p.i, y: Math.max(top + 8, Math.min(base - r, y)) })
          setMoved(m => new Map(m).set(p.i, back(x)))
        }}
        onPointerUp={ev => { const p = press.current; press.current = null; setHeld(null); if (p && !p.far) pickRows(id, t, [p.i], ev.shiftKey) }}
        onPointerCancel={() => { press.current = null; setHeld(null) }}>
        {spots && <svg width={w} height={h} role="img" aria-label={`${c.name}의 점 그래프. 평균 ${fmt(now.mean)}, 중앙값 ${fmt(now.median)}`}>
          <g className="axes">{ticks(e[0], e[1], w / 80).map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={top} y2={base} /><text x={xs(v)} y={base + 17} textAnchor="middle">{fmt(v)}</text></g>)}
            {!slim && <text className="name" x={w / 2} y={h - 8} textAnchor="middle">{c.name}</text>}</g>
          {[...moved].map(([i, v]) => v !== c.num[i] && <circle key={i} className="home" cx={xs(c.num[i])} cy={base - r} r={r} />)}
          {rows.map((i, k) => {
            const p = at(k), dim = (hot && !hot.has(t.ids[i])) || (focus !== null && by && by.num[i] !== focus)
            return <circle key={i} className={`dot1${moved.has(i) ? ' gone' : ''}${hot?.has(t.ids[i]) ? ' on' : ''}`} cx={p.x} cy={p.y} r={held?.i === i ? r + 2.5 : r} fill={by ? paint(by.num[i]) : '#2e86de'} opacity={dim ? 0.18 : 0.88} />
          })}
          <Mark v={now.mean} old={was.mean} name="평균" cls="avg" row={22} />
          <Mark v={now.median} old={was.median} name="중앙값" cls="mid" row={46} />
        </svg>}
      </div>
      {!slim && <footer>{moved.size > 0
        ? <><span>표준편차 <b>{fmt(was.sd)}</b> → <b>{fmt(now.sd)}</b></span><span>그래프에서만 옮겼어요. 데이터는 그대로예요.</span><button onClick={() => setMoved(new Map())}><Undo2 size={14} /> 모두 제자리로</button></>
        : <span>점 하나를 멀리 끌어 보세요. 평균과 중앙값 가운데 어느 쪽이 더 많이 움직일까요? 데이터는 바뀌지 않아요.</span>}</footer>}
    </>
  )
}

/** 점 그래프 하나, 또는 집단마다 하나씩 나란히 */
export function DotPanels({ split, ...p }: { id: string; t: Table; c: Column; by?: Column; focus: number | null; split: Panels | null }) {
  const { t, c } = p
  const groups = useMemo(() => {
    const g = Array.from({ length: split?.names.length ?? 1 }, () => [] as number[])
    for (let i = 0; i < t.n; i++) if (!Number.isNaN(c.num[i])) g[split ? split.code[i] : 0]?.push(i)
    return g
  }, [t, c, split])
  return split ? <Many {...p} groups={groups} names={split.names} /> : <DotPlot {...p} groups={groups} />
}
function Many({ names, groups, ...p }: { id: string; t: Table; c: Column; by?: Column; focus: number | null; groups: number[][]; names: string[] }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const n = groups.length, cols = columnsFor(n, w, h, 190)
  return (
    <>
      <div className="panels" ref={ref} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: `minmax(190px, ${Math.floor(h / Math.ceil(n / cols))}px)` }}>
        {w > 0 && groups.map((g, k) => <div key={k} className="panel1">{g.length ? <DotPlot {...p} groups={groups} k={k} name={names[k]} /> : <h4>{names[k]} <small>0행</small></h4>}</div>)}
      </div>
      <footer><span>가로축은 모두 {p.c.name}이고 범위가 같아요. 점을 끌면 그 집단의 평균과 중앙값만 바뀌고, 데이터는 그대로예요.</span></footer>
    </>
  )
}
