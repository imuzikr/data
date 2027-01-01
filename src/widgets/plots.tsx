import { useEffect, useMemo, useRef, useState } from 'react'
import { features, fmt, josa, takeRows, target, type Column, type Table } from '../core/table'
import { extent, mean, present, quantile, rng, sd, ticks } from '../core/stats'
import { NONE, STATS, along, density, groupsOf, lines, readDate, summary, type Stat } from '../core/summary'
import { columnsFor, panelsOf } from '../core/split'
import { partly } from '../ml/cover'
import { CoverNote } from './notice'
import { pad, roomy } from './charts'
import { growWindow, tallFor } from '../store'
import { wide } from './Grid'
import { Check, Pick, Seg, Slide, Spots, SplitPick, pickRows, useHeld, useLinked, byName, cats, nums, paint, telling, useSet, useSize, type ViewProps } from './parts'

const MANY = 60
/** 막대나 바이올린을 나눌 수 있는 열. 값의 가짓수가 너무 많으면 뺀다. */
const splitters = (t: Table, most = MANY) => t.cols.filter(c => c.kind === 'cat' || (c.kind === 'num' ? new Set(present(c.num)).size <= Math.min(most, t.n / 3 + 1) : new Set(c.text).size <= most))
/** 나눈 이름의 색. 범주 열이면 다른 그래프와 같은 색을 쓴다. */
const shade = (c: Column, name: string, k: number) => paint(c.kind === 'cat' ? c.cats.indexOf(name) : k)
const Names = ({ list }: { list: [string, string][] }) => <ul className="legend">{list.map(([n, c]) => <li key={n}><i style={{ background: c }} />{n}</li>)}</ul>
const None = ({ children }: { children: string }) => <div className="empty"><p>{children}</p></div>

/** 칸이 좁아 이름이 겹치면 기울이고, 아주 길면 줄인다. */
function slant(names: string[], slot: number) {
  const long = Math.max(0, ...names.map(wide)), tilt = long > slot - 8
  const room = tilt ? Math.min(86, 22 + long * 0.62) : 24
  const cut = (s: string) => { let w = 0, o = ''; for (const ch of s) { w += wide(ch); if (w > 104) return o + '…'; o += ch } return o }
  return { room, text: (s: string, x: number, y: number) => <text key={s} className="tag" x={x} y={y} transform={tilt ? `rotate(-38 ${x} ${y})` : undefined} textAnchor={tilt ? 'end' : 'middle'}>{tilt ? cut(s) : s}<title>{s}</title></text> }
}

/** 세로축은 제자리에 두고 그림만 옆으로 미는 틀 */
function Side({ min, n, names, y, range, label, zero, children }: { min: number; n: number; names: string[]; y: string; range: [number, number]; label: string; zero?: boolean; children: (x: (i: number) => number, slot: number, ys: (v: number) => number) => React.ReactNode }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const slot = Math.max(min, (w - pad.l - pad.r) / Math.max(1, n)), W = pad.l + slot * n + pad.r
  const tag = slant(names, slot), base = h - tag.room - (W > w ? 12 : 4)
  const ys = (v: number) => base - ((v - range[0]) / (range[1] - range[0] || 1)) * (base - pad.t - 8)
  const x = (i: number) => pad.l + slot * (i + 0.5)
  const yt = ticks(range[0], range[1], h / 60)
  return (
    <div className="plot side" ref={ref}>
      {w > 150 && h > 110 && <>
        <div className="slide-x" style={{ width: w, height: h }}><svg width={Math.floor(W)} height={h - (W > w ? 10 : 0)} role="img" aria-label={label}>
          <g className="axes">{yt.map(v => <line key={v} x1={pad.l} x2={W - pad.r} y1={ys(v)} y2={ys(v)} style={zero && v === 0 ? { stroke: '#9aa1b3' } : undefined} />)}</g>
          {children(x, slot, ys)}
          {names.map((s, i) => tag.text(s, x(i), base + 18))}
        </svg></div>
        <svg className="over" width={pad.l} height={h - (W > w ? 12 : 0)}><rect width={pad.l - 1} height={W > w ? h : base + 5} fill="#fff" />
          <g className="axes">{yt.map(v => <text key={v} x={pad.l - 8} y={ys(v) + 4} textAnchor="end">{fmt(v)}</text>)}
            <text className="name" transform={`translate(17 ${(pad.t + base) / 2}) rotate(-90)`} textAnchor="middle">{y}</text></g></svg>
      </>}
    </div>
  )
}

/** 집단마다 하나씩 나란히 놓는 틀 */
function Panes({ n, children }: { n: number; children: (k: number) => React.ReactNode }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>(), cols = columnsFor(n, w, h, 170)
  return <div className="panels" ref={ref} style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridAutoRows: `minmax(170px, ${Math.floor(h / Math.ceil(n / cols))}px)` }}>
    {w > 0 && Array.from({ length: n }, (_, k) => <div key={k} className="panel1">{children(k)}</div>)}</div>
}

export function BarView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const groups = useMemo(() => splitters(t), [t])
  const tg = target(t)
  const x = groups.find(c => c.name === s.x) ?? groups.find(c => c === tg && c.kind === 'cat') ?? groups.find(c => c.kind === 'cat') ?? groups[0]
  const list = nums(t).filter(c => c !== x)
  const best = useMemo(() => telling(t), [t])
  const y = list.find(c => c.name === s.y) ?? (tg && list.includes(tg) ? tg : best.find(c => c !== x && c.name !== '행 수')) ?? list[0]
  const stat: Stat = y ? s.stat : 'count'
  const by = s.by ? groups.find(c => c.name === s.by && c !== x) : undefined
  const hot = useLinked(t)
  const split = useMemo(() => panelsOf(t, s.split), [t, s.split])
  const where = useMemo(() => x && { x: groupsOf(x, t.n), by: by && groupsOf(by, t.n) }, [x, by, t])
  const d = useMemo(() => {
    if (!x) return null
    const r = summary(t, x, stat === 'count' ? undefined : y, stat, by)
    const order = r.names.map((_, i) => i)
    const big = (i: number) => r.cells[i].reduce((a, c) => a + (c.value || 0), 0) / (stat === 'count' || stat === 'sum' ? 1 : Math.max(1, r.cells[i].filter(c => c.n).length))
    if (s.sort) order.sort((a, b) => big(b) - big(a))
    const whole = { k: 0, t, names: order.map(i => r.names[i]), cells: order.map(i => r.cells[i]) }
    if (!split) return { parts: r.parts, sets: [whole] }
    // 나란히 볼 때도 막대의 자리와 순서는 모든 그래프에서 같다. 그 집단에 없는 막대는 비워 둔다.
    const sets = split.names.map((_, k) => {
      const sub = takeRows(t, Array.from({ length: t.n }, (_, i) => i).filter(i => split.code[i] === k)), col = (c?: Column) => c && sub.cols.find(o => o.name === c.name)
      const q = summary(sub, col(x)!, stat === 'count' ? undefined : col(y), stat, col(by))
      const part = r.parts.map(p => q.parts.indexOf(p))
      return { k, t: sub, names: whole.names, cells: whole.names.map(n => { const a = q.names.indexOf(n); return (by ? part : [0]).map(b => (a < 0 || b < 0 ? NONE : q.cells[a][b])) }) }
    })
    return { parts: r.parts, sets }
  }, [t, x, y, stat, by, s.sort, split])
  const share = stat === 'count' || stat === 'sum'
  const spread = s.spread && stat === 'mean'
  const ends = useMemo((): [number, number] => {
    const all = d?.sets.flatMap(q => q.cells.flat()).filter(c => c.n).flatMap(c => (spread ? [c.value - c.sd, c.value + c.sd] : [c.value])) ?? []
    const [lo, hi] = extent([...all, ...(hot && !share && y ? Array.from(y.num).filter((v, i) => hot.has(t.ids[i]) && !Number.isNaN(v)) : [])])
    return [Math.min(0, lo), Math.max(0, hi)]
  }, [d, spread, hot, share, y, t])
  const held = useHeld(`${x?.name}|${y?.name}|${stat}`, ends)
  if (!x || !d) return <None>집단으로 나눌 수 있는 열이 필요해요.</None>
  const K = Math.max(1, d.parts.length)
  const inside = (name: string, k: number, panel: number) => { const a = where!.x.names.indexOf(name); return Array.from({ length: t.n }, (_, i) => i).filter(i => where!.x.code[i] === a && (!where!.by || where!.by.code[i] === k) && (!split || split.code[i] === panel)) }
  // 행 수와 합계는 막대 안의 몫으로, 나머지는 행마다의 값을 점으로 강조한다.
  const range: [number, number] = [ends[0] < 0 ? held[0] * 1.06 : 0, held[1] * 1.06 || 1]
  const word = STATS.find(x => x[0] === stat)![1]
  // 집단마다 한 행뿐이면(이미 묶어서 계산한 표) 평균을 낸 것이 아니라 그 값 그대로다.
  const single = d.sets.every(q => q.cells.flat().every(c => c.n <= 1))
  const color = (i: number, k: number) => (by ? shade(by, d.parts[k], k) : x === tg ? shade(x, d.sets[0].names[i], i) : '#2e86de')
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="집단" value={x.name} options={groups.map(c => c.name)} onChange={x => set({ x })} />
        <Pick label="계산" value={stat} options={y ? STATS : STATS.filter(x => x[0] === 'count')} onChange={stat => set({ stat })} />
        {stat !== 'count' && y && <Pick label="값" value={y.name} options={list.map(c => c.name)} onChange={y => set({ y })} />}
        <Pick label="색으로 나누기" value={by?.name ?? ''} none="나누지 않음" options={groups.filter(c => c !== x).map(c => c.name)} onChange={by => set({ by })} />
        <SplitPick t={t} value={s.split} onChange={split => { growWindow(id, tallFor('bar', { split })); set({ split }) }} />
      </div>
      <div className="looks"><Check label="크기순으로" on={!!s.sort} set={sort => set({ sort })} /><Check label="표준편차 표시" on={!!spread} off={stat !== 'mean'} set={spread => set({ spread })} /></div>
      {by && <Names list={d.parts.map((p, k) => [p, shade(by, p, k)])} />}
      {(() => {
        const draw = (q: (typeof d.sets)[0]) => <Side min={Math.max(30, K * 15 + 10)} n={q.names.length} names={q.names} y={split ? '' : stat === 'count' ? '행 수' : single ? y!.name : `${y!.name} ${word}`} range={range} zero label={`${split ? `${split.names[q.k]}, ` : ''}${x.name}마다 ${stat === 'count' ? '' : y!.name + ' '}${word}`}>
        {(at, slot, ys) => {
          const bw = Math.min(64, (slot * 0.78) / K)
          return q.cells.map((row, i) => row.map((c, k) => {
            if (!c.n || Number.isNaN(c.value)) return null
            const X = at(i) - (bw * K) / 2 + k * bw, a = ys(0), b = ys(c.value), fill = color(i, k), up = c.value >= 0, tip = spread ? ys(c.value + (up ? c.sd : -c.sd)) : b
            const chosen = hot ? inside(q.names[i], k, q.k).filter(r => hot.has(t.ids[r])) : []
            const part = !hot || !share ? 0 : stat === 'count' ? chosen.length : chosen.reduce((a, r) => a + (y!.num[r] || 0), 0)
            return <g key={`${i}/${k}`} className="bar pickable" onClick={e => pickRows(id, t, inside(q.names[i], k, q.k), e.shiftKey)}><title>{`${q.names[i]}${by ? ` · ${d.parts[k]}` : ''}\n${word} ${fmt(c.value)}\n${c.n.toLocaleString()}행${c.sd >= 0 ? `, 표준편차 ${fmt(c.sd)}` : ''}`}</title>
              <rect x={X + 1} y={Math.min(a, b)} width={Math.max(2, bw - 2)} height={Math.max(1, Math.abs(a - b))} rx={Math.min(5, bw / 4)} fill={fill} opacity={hot ? 0.3 : 1} />
              {part !== 0 && <rect className="part" x={X + 1} y={Math.min(a, ys(part))} width={Math.max(2, bw - 2)} height={Math.max(1, Math.abs(a - ys(part)))} rx={Math.min(5, bw / 4)} fill={fill} />}
              {hot && !share && <Spots list={chosen.filter(r => !Number.isNaN(y!.num[r])).map(r => ({ key: r, x: X + bw / 2 + (rng(t.ids[r] + 1)() - 0.5) * bw * 0.6, y: ys(y!.num[r]) }))} />}
              {spread && c.n > 1 && <path className="whisker" d={`M${X + bw / 2} ${ys(c.value - c.sd)}V${ys(c.value + c.sd)}m-5 0h10M${X + bw / 2 - 5} ${ys(c.value - c.sd)}h10`} />}
              {wide(fmt(c.value)) < bw + (K > 1 ? 2 : 8) && <text className="val" x={X + bw / 2} y={up ? tip - 6 : tip + 15} textAnchor="middle">{fmt(c.value)}</text>}</g>
          }))
        }}
      </Side>
        return split ? <Panes n={d.sets.length}>{k => <><h4>{split.names[k]} <small>{d.sets[k].t.n.toLocaleString()}행</small></h4>{draw(d.sets[k])}</>}</Panes> : draw(d.sets[0])
      })()}
      <footer><span>막대는 늘 0에서 시작해요.{spread ? ' 가는 선은 평균에서 표준편차만큼 위아래입니다.' : ''} 막대 위에 올려 두면 자세한 값이 보여요.</span></footer>
    </div>
  )
}

const TIME = /연도|년도|^년$|날짜|일자|일시|시간|시각|^월$|^일$|요일|학년|year|date|time|month|day/i
const DAY = 86400000
function timeTicks(lo: number, hi: number, count: number): number[] {
  const days = (hi - lo) / DAY / count
  if (days < 20) return ticks(lo / DAY, hi / DAY, count).filter(Number.isInteger).map(d => d * DAY)
  const step = [1, 2, 3, 6, 12, 24, 60, 120, 240, 600].find(m => m * 30.4 >= days) ?? 1200
  const a = new Date(lo), out: number[] = []
  for (let m = Math.ceil((a.getUTCFullYear() * 12 + a.getUTCMonth()) / step) * step; ; m += step) { const v = Date.UTC(Math.floor(m / 12), m % 12); if (v > hi) return out; if (v >= lo) out.push(v) }
}
const day = (v: number) => new Date(v).toISOString().slice(0, 10)

export function LineView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const guess = useMemo(() => {
    const timed = t.cols.filter(c => c.kind !== 'text' || t.n < 2000)
    const rising = (c: Column) => c.kind === 'num' && t.n > 2 && c.num.every((v, i) => !i || v > c.num[i - 1])
    return (timed.find(c => TIME.test(c.name)) ?? t.cols.find(c => c.kind !== 'num' && Array.from({ length: Math.min(5, t.n) }, (_, i) => (c.kind === 'text' ? c.text[i] : c.cats[c.num[i]] ?? '')).every(v => !Number.isNaN(readDate(v)))) ?? t.cols.find(rising))?.name ?? ''
  }, [t])
  const x = byName(t, s.x ?? guess)
  const list = nums(t).filter(c => c !== x)
  const picked = (s.ys as string[]).flatMap(n => list.find(c => c.name === n) ?? [])
  const ys = picked.length ? picked : list.slice(0, list.length <= 3 ? 3 : 1)
  const splits = cats(t).filter(c => c !== x && c.cats.length <= 20)
  const by = s.by ? splits.find(c => c.name === s.by) : undefined
  const hot = useLinked(t)
  const d = useMemo(() => {
    const { at, scale } = along(t, x)
    const all = ys.map(c => ({ c, k: list.indexOf(c), lines: lines(t, at, c, by).map((l, k) => ({ ...l, color: by ? shade(by, l.name, k) : paint(list.indexOf(c)) })).filter(l => l.points.length) })).filter(a => a.lines.length)
    // 눈금이 비슷한 열끼리만 한 그래프에 겹친다. 그러지 않으면 작은 쪽이 납작해진다.
    const panels: { range: [number, number]; cols: string[]; lines: { name: string; color: string; points: (typeof all)[0]['lines'][0]['points'] }[] }[] = []
    for (const a of all) {
      const pts = a.lines.flatMap(l => l.points), r = extent(pts.flatMap(p => (s.range ? [p.lo, p.hi] : [p.y])))
      const near = by ? undefined : panels.find(p => { const u = Math.max(p.range[1], r[1]) - Math.min(p.range[0], r[0]); return u <= 3 * Math.min(p.range[1] - p.range[0], r[1] - r[0]) })
      if (near) { near.range = [Math.min(near.range[0], r[0]), Math.max(near.range[1], r[1])]; near.cols.push(a.c.name); near.lines.push(...a.lines) } else panels.push({ range: r, cols: [a.c.name], lines: a.lines })
    }
    const places = [...new Set(panels.flatMap(p => p.lines.flatMap(l => l.points.map(q => q.x))))].sort((a, b) => a - b)
    const many = panels.some(p => p.lines.some(l => l.points.some(q => q.n > 1)))
    return { at, scale, panels, places, many }
  }, [t, x, ys.map(c => c.name).join('\n'), by, s.range])
  if (!list.length) return <None>숫자로 된 열이 있어야 그릴 수 있어요.</None>
  const ex = roomy(extent(d.places), 0.02)
  const xs = (v: number) => pad.l + ((v - ex[0]) / (ex[1] - ex[0])) * (w - pad.l - pad.r)
  const say = (v: number) => (d.scale.kind === 'date' ? day(v) : d.scale.kind === 'name' ? d.scale.names[v] : fmt(v))
  const fit = Math.max(1, Math.ceil(d.scale.names.length / Math.max(1, (w - pad.l) / (Math.max(30, ...d.scale.names.slice(0, 200).map(wide)) + 12))))
  const xt = d.scale.kind === 'date' ? timeTicks(ex[0], ex[1], w / 95) : d.scale.kind === 'name' ? d.scale.names.map((_, i) => i).filter(i => i % fit === 0) : ticks(ex[0], ex[1], w / 80).filter(v => x || Number.isInteger(v))
  const H = Math.max(h - 1, d.panels.length * 118 + 50), ph = (H - 50) / Math.max(1, d.panels.length)
  const tip = hover === null ? [] : d.panels.flatMap(p => p.lines.flatMap(l => { const q = l.points.find(q => q.x === hover); return q ? [{ name: by && d.panels.length > 1 ? `${p.cols[0]} · ${l.name}` : l.name, color: l.color, q }] : [] }))
  const find = (px: number) => { let b: number | null = null; for (const v of d.places) if (b === null || Math.abs(xs(v) - px) < Math.abs(xs(b) - px)) b = v; return b }
  const dots = s.dots && d.places.length < (w - pad.l) / 6
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="가로축" value={x?.name ?? ''} none="행 순서" options={t.cols.filter(c => c.kind !== 'text' || t.n < 2000).map(c => c.name)} onChange={x => set({ x })} />
        <Pick label="색으로 나누기" value={by?.name ?? ''} none="나누지 않음" options={splits.map(c => c.name)} onChange={by => set({ by })} />
        <div className="looks in"><Check label="점 표시" on={!!s.dots} set={dots => set({ dots })} />{d.many && <Check label="가장 작은 값과 큰 값" on={!!s.range} set={range => set({ range })} />}</div>
      </div>
      <div className="chips pad-x" role="group" aria-label="그릴 열">{list.map((c, k) => { const on = ys.includes(c); return <button key={c.name} aria-pressed={on} onClick={() => { const next = on ? ys.filter(y => y !== c) : [...ys, c]; if (next.length) set({ ys: list.filter(y => next.includes(y)).map(y => y.name) }) }}>{!by && <i style={{ background: on ? paint(k) : '#c9ccd3' }} />}{c.name}</button> })}</div>
      {by && <Names list={by.cats.map((c, k) => [c, paint(k)])} />}
      <div className="plot scroll" ref={ref} onPointerMove={e => setHover(find(e.clientX - ref.current!.getBoundingClientRect().left))} onPointerDown={e => setHover(find(e.clientX - ref.current!.getBoundingClientRect().left))} onPointerLeave={() => setHover(null)}>
        {w > 150 && <svg width={w} height={H} role="img" aria-label={`${ys.map(c => c.name).join(', ')}의 꺾은선그래프`}>
          {d.panels.map((p, i) => {
            const top = i * ph + 12, low = (i + 1) * ph - 8, e = roomy(p.range, 0.08)
            const yy = (v: number) => low - ((v - e[0]) / (e[1] - e[0])) * (low - top)
            return <g key={p.cols.join()}>
              <g className="axes">{xt.map(v => <line key={v} x1={xs(v)} x2={xs(v)} y1={top} y2={low} />)}
                {ticks(e[0], e[1], ph / 45).map(v => <g key={v}><line x1={pad.l} x2={w - pad.r} y1={yy(v)} y2={yy(v)} /><text x={pad.l - 8} y={yy(v) + 4} textAnchor="end">{fmt(v)}</text></g>)}
                {(by || d.panels.length > 1) && <text className="name on-line" x={pad.l + 8} y={top + 15}>{p.cols.join(', ')}</text>}</g>
              {p.lines.map(l => <g key={l.name}>
                {s.range && d.many && <path d={`M${l.points.map(q => `${xs(q.x)} ${yy(q.hi)}`).join('L')}L${[...l.points].reverse().map(q => `${xs(q.x)} ${yy(q.lo)}`).join('L')}Z`} fill={l.color} opacity="0.15" />}
                <path d={`M${l.points.map(q => `${xs(q.x).toFixed(1)} ${yy(q.y).toFixed(1)}`).join('L')}`} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                {l.points.map(q => (dots || q.x === hover || l.points.length === 1) && <circle key={q.x} cx={xs(q.x)} cy={yy(q.y)} r={q.x === hover ? 5.5 : 3.5} fill={l.color} stroke="#fff" strokeWidth={q.x === hover ? 2 : 1} />)}
              </g>)}
              {hot && <Spots list={p.cols.flatMap((name, j) => { const c = byName(t, name)!; return Array.from({ length: t.n }, (_, i) => i).filter(i => hot.has(t.ids[i]) && !Number.isNaN(d.at[i] + c.num[i])).map(i => ({ key: i * p.cols.length + j, x: xs(d.at[i]), y: Math.max(top, Math.min(low, yy(c.num[i]))) })) })} />}
            </g>
          })}
          <g className="axes">{xt.map(v => <text key={v} x={xs(v)} y={H - 34} textAnchor="middle">{d.scale.kind === 'date' ? day(v).slice(0, xt.length > 1 && xt[1] - xt[0] > 300 * DAY ? 4 : xt[1] - xt[0] > 20 * DAY ? 7 : 10) : say(v)}</text>)}
            <text className="name" x={(pad.l + w - pad.r) / 2} y={H - 9} textAnchor="middle">{x?.name ?? '행 순서'}</text></g>
          {hover !== null && <line x1={xs(hover)} x2={xs(hover)} y1={10} y2={H - 50} stroke="#1f2547" strokeDasharray="3 4" opacity="0.5" />}
        </svg>}
        {hover !== null && tip.length > 0 && <div className="tipbox" style={{ left: xs(hover) > w / 2 ? Math.max(4, xs(hover) - 200) : xs(hover) + 14, width: 186, top: 14 }}><b>{x ? `${x.name} ${say(hover)}` : `${say(hover)}번째 행`}</b>{tip.slice(0, 9).map(a => <span key={a.name}><i style={{ background: a.color }} />{a.name} <em>{fmt(a.q.y)}</em></span>)}</div>}
      </div>
      <footer><span>{d.many ? '가로축 값이 같은 행이 여럿이면 평균을 이어요.' : '그래프 위에 올려 두면 그 자리의 값이 보여요.'}{d.panels.length > 1 && !by ? ' 크기가 많이 다른 열은 따로 그렸어요.' : ''}</span></footer>
    </div>
  )
}

export function ViolinView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const tg = target(t)
  const best = useMemo(() => telling(t), [t])
  const groups = useMemo(() => splitters(t, 30), [t])
  const hot = useLinked(t)
  const v = byName(t, s.value) ?? best[0] ?? nums(t)[0]
  const g = s.group === '' ? undefined : groups.find(c => c.name === s.group && c !== v) ?? groups.find(c => c === tg && c.kind === 'cat') ?? groups.find(c => c.kind === 'cat')
  const d = useMemo(() => {
    if (!v) return null
    const by = g ? groupsOf(g, t.n) : { names: ['전체'], code: new Int32Array(t.n) }
    const range = roomy(extent(v.num), 0.12)
    const list = by.names.flatMap((name, k) => {
      const x = Array.from(v.num).filter((a, i) => by.code[i] === k && !Number.isNaN(a)).sort((a, b) => a - b)
      return x.length ? [{ name, k, n: x.length, q: [0.25, 0.5, 0.75].map(p => quantile(x, p)), m: mean(x), curve: density(x, s.wide, range[0], range[1], 100) }] : []
    })
    return { range, list, code: by.code, top: Math.max(...list.map(l => Math.max(...l.curve))) }
  }, [t, v, g, s.wide])
  if (!v || !d) return <None>숫자로 된 열이 있어야 그릴 수 있어요.</None>
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="변수" value={v.name} options={nums(t).map(c => c.name)} onChange={value => set({ value })} />
        <Pick label="집단" value={g?.name ?? ''} none="나누지 않음" options={groups.filter(c => c !== v).map(c => c.name)} onChange={group => set({ group })} />
        <Slide label="부드럽게" value={s.wide} min={0.3} max={2} step={0.1} show={x => `${x}배`} onChange={wide => set({ wide })} />
        <div className="looks in"><Check label="상자 겹치기" on={!!s.box} set={box => set({ box })} /></div>
      </div>
      <Side min={64} n={d.list.length} names={d.list.map(l => l.name)} y={v.name} range={d.range} label={`${v.name}의 바이올린 그림`}>
        {(at, slot, ys) => d.list.map((l, i) => {
          const X = at(i), W = Math.min(90, slot * 0.44), c = g ? shade(g, l.name, l.k) : '#2e86de', top = Math.max(...l.curve)
          const pts = l.curve.map((p, j) => [(p / d.top) * W, ys(d.range[0] + ((d.range[1] - d.range[0]) * j) / 100), p] as const).filter(p => p[2] > top * 0.004)
          const mine = Array.from({ length: t.n }, (_, i) => i).filter(i => d.code[i] === l.k && !Number.isNaN(v.num[i]))
          return <g key={l.name} className="pickable" onClick={e => pickRows(id, t, mine, e.shiftKey)}><title>{`${l.name} ${l.n.toLocaleString()}행\n중앙값 ${fmt(l.q[1])}, 평균 ${fmt(l.m)}\n가운데 절반 ${fmt(l.q[0])} ~ ${fmt(l.q[2])}`}</title>
            <path d={`M${pts.map(p => `${(X + p[0]).toFixed(1)} ${p[1].toFixed(1)}`).join('L')}L${[...pts].reverse().map(p => `${(X - p[0]).toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`} fill={c} fillOpacity="0.3" stroke={c} strokeWidth="2" strokeLinejoin="round" />
            {s.box && <><rect x={X - 5} y={ys(l.q[2])} width="10" height={Math.max(1, ys(l.q[0]) - ys(l.q[2]))} rx="4" fill={c} /><circle cx={X} cy={ys(l.q[1])} r="4.5" fill="#fff" stroke={c} strokeWidth="2" /></>}
            {hot && <Spots list={mine.filter(i => hot.has(t.ids[i])).map(i => ({ key: i, x: X + (rng(t.ids[i] + 1)() - 0.5) * W * 0.9, y: ys(v.num[i]) }))} />}</g>
        })}
      </Side>
      <footer><span>두꺼운 곳일수록 그 값을 가진 행이 많습니다.{s.box ? ' 가운데 막대는 가운데 절반, 흰 점은 중앙값이에요.' : ''}</span></footer>
    </div>
  )
}

const WHITE = [250, 250, 252], LOW = [221, 79, 120], HIGH = [30, 104, 190]
/** 평균보다 작으면 분홍, 크면 파랑. z는 평균에서 표준편차 몇 배만큼 떨어졌는지다. */
const warm = (z: number) => { if (Number.isNaN(z)) return [206, 209, 217]; const k = Math.min(1, Math.abs(z) / 2.2), to = z < 0 ? LOW : HIGH; return WHITE.map((a, i) => Math.round(a + (to[i] - a) * k)) }

/** 참과 거짓이 이어지는 구간 */
function runs(on: boolean[]) { const out: [number, number, boolean][] = []; on.forEach((v, i) => { const l = out[out.length - 1]; if (l && l[2] === v) l[1] = i + 1; else out.push([i, i + 1, v]) }); return out }

/** 비슷한 행끼리 가까이 오게 줄 세울 값: 가장 많이 퍼진 방향의 위치 */
function drift(z: Float64Array[], n: number) {
  let w = z.map(() => 1)
  const score = new Float64Array(n)
  for (let it = 0; it < 30; it++) {
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < z.length; j++) s += (z[j][i] || 0) * w[j]; score[i] = s }
    w = z.map(c => { let s = 0; for (let i = 0; i < n; i++) s += (c[i] || 0) * score[i]; return s })
    const len = Math.hypot(...w) || 1
    w = w.map(v => v / len)
  }
  return score
}

export function HeatmapView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [tip, setTip] = useState<{ x: number; y: number; r: number; c: number } | null>(null)
  const tg = target(t)
  const groups = useMemo(() => splitters(t, 30).filter(c => c.kind !== 'num'), [t])
  const g = s.group === '' ? undefined : groups.find(c => c.name === s.group) ?? groups.find(c => c === tg) ?? groups.find(c => c.name.startsWith('묶음'))
  const mode = g ? s.mode : 'rows'
  const all = useMemo(() => features(t).filter(c => c.kind === 'num'), [t])
  const cols = all.slice(0, 40)
  const d = useMemo(() => {
    const z = cols.map(c => { const v = present(c.num), m = mean(v), q = sd(v) || 1; return c.num.map(x => (x - m) / q) })
    const by = g ? groupsOf(g, t.n) : { names: [''], code: new Int32Array(t.n) }
    if (mode === 'group') return { z, by, order: [] as number[], cells: by.names.map((_, k) => cols.map((c, j) => { const r = Array.from({ length: t.n }, (_, i) => i).filter(i => by.code[i] === k && !Number.isNaN(c.num[i])); return { v: r.length ? mean(r.map(i => c.num[i])) : NaN, z: r.length ? mean(r.map(i => z[j][i])) : NaN } })) }
    const near = drift(z, t.n)
    return { z, by, cells: [], order: Array.from({ length: t.n }, (_, i) => i).filter(i => by.code[i] >= 0).sort((a, b) => by.code[a] - by.code[b] || near[b] - near[a]) }
  }, [t, g, mode])
  const hot = useLinked(t)
  const L = Math.min(130, 20 + Math.max(0, ...d.by.names.map(wide))) + (mode === 'rows' ? 12 : 0)
  const slot = (w - L - 14) / Math.max(1, cols.length), tag = slant(cols.map(c => c.name), slot)
  const B = h - tag.room - 2, T = 6, n = d.order.length
  useEffect(() => {
    const c = canvas.current
    if (!c || mode !== 'rows' || !n) return
    // 화면보다 행이 많으면 이웃한 행끼리 평균을 내어 한 줄로 그린다.
    const R = Math.min(n, 1200), img = new ImageData(cols.length, R)
    for (let r = 0; r < R; r++) for (let j = 0; j < cols.length; j++) {
      let sum = 0, k = 0
      for (let i = Math.floor((r * n) / R); i < Math.floor(((r + 1) * n) / R); i++) { const v = d.z[j][d.order[i]]; if (!Number.isNaN(v)) { sum += v; k++ } }
      img.data.set([...warm(k ? sum / k : NaN), 255], (r * cols.length + j) * 4)
    }
    c.width = cols.length; c.height = R
    c.getContext('2d')!.putImageData(img, 0, 0)
  }, [d, mode, n, cols.length, w > 0])
  if (!cols.length) return <None>숫자로 된 특성이 있어야 그릴 수 있어요.</None>
  const spans = mode === 'rows' && g ? d.by.names.map((name, k) => ({ name, k, a: d.order.findIndex(i => d.by.code[i] === k), n: d.order.filter(i => d.by.code[i] === k).length })) : []
  const point = (e: React.PointerEvent) => {
    const q = ref.current!.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top
    const c = Math.floor((x - L) / slot), r = Math.floor(((y - T) / (B - T)) * n)
    setTip(mode === 'rows' && c >= 0 && c < cols.length && r >= 0 && r < n ? { x, y, c, r: d.order[r] } : null)
  }
  const ch = (B - T) / Math.max(1, d.cells.length)
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="집단" value={g?.name ?? ''} none="나누지 않음" options={groups.map(c => c.name)} onChange={group => set({ group })} />
        {g && <Seg label="보기" value={mode} options={[['rows', '모든 행'], ['group', '집단 평균']]} onChange={mode => set({ mode })} />}
      </div>
      <div className="scale"><span>평균보다 작음</span><i style={{ background: `linear-gradient(90deg, rgb(${LOW}), rgb(${WHITE}), rgb(${HIGH}))` }} /><span>평균보다 큼</span></div>
      <div className="plot" ref={ref} style={{ touchAction: 'pan-y' }} onPointerMove={point} onPointerDown={point} onPointerLeave={() => setTip(null)}>
        {w > 150 && h > 100 && <>
          {mode === 'rows' && <canvas ref={canvas} style={{ left: L, top: T, width: slot * cols.length, height: B - T, imageRendering: 'pixelated' }} />}
          <svg width={w} height={h} role="img" aria-label="히트맵">
            {spans.filter(p => p.n).map(p => { const y = T + (p.a / n) * (B - T), q = (p.n / n) * (B - T); return <g key={p.name}><rect x={L - 10} y={y} width="6" height={Math.max(1, q - 1)} rx="2" fill={shade(g!, p.name, p.k)} />{q > 13 && <text className="tag" x={L - 16} y={y + q / 2 + 4} textAnchor="end">{p.name}</text>}{p.a > 0 && <line x1={L} x2={L + slot * cols.length} y1={y} y2={y} stroke="#fff" strokeWidth="2" />}</g> })}
            {hot && mode === 'rows' && runs(d.order.map(i => hot.has(t.ids[i]))).map(([a, b, on]) => { const y = T + (a / n) * (B - T), q = ((b - a) / n) * (B - T); return on ? <rect key={a} className="mark" x={L + slot * cols.length + 2} y={y} width="7" height={Math.max(1.5, q)} /> : <rect key={a} x={L} y={y} width={slot * cols.length} height={q} fill="#fff" opacity="0.66" /> })}
            {d.cells.map((row, k) => <g key={d.by.names[k]}><text className="tag" x={L - 8} y={T + ch * (k + 0.5) + 4} textAnchor="end">{d.by.names[k]}</text>
              {row.map((c, j) => <g key={cols[j].name}><title>{`${d.by.names[k]} · ${cols[j].name}\n평균 ${fmt(c.v)}`}</title><rect x={L + slot * j + 1} y={T + ch * k + 1} width={Math.max(1, slot - 2)} height={Math.max(1, ch - 2)} rx="5" fill={`rgb(${warm(c.z * 1.6)})`} />
                {wide(fmt(c.v, 3)) < slot - 6 && ch > 18 && <text className="val" x={L + slot * (j + 0.5)} y={T + ch * (k + 0.5) + 4.5} textAnchor="middle" style={Math.abs(c.z) > 0.85 ? { fill: '#fff' } : undefined}>{fmt(c.v, 3)}</text>}</g>)}</g>)}
            {cols.map((c, j) => tag.text(c.name, L + slot * (j + 0.5), B + 17))}
          </svg>
          {tip && <div className="tipbox" style={{ left: Math.max(4, Math.min(tip.x + 12, w - 180)), top: Math.max(4, Math.min(tip.y - 12, h - 70)) }}><b>{t.ids[tip.r] + 1}번 행</b><span>{cols[tip.c].name} <em>{Number.isNaN(cols[tip.c].num[tip.r]) ? '비어 있음' : fmt(cols[tip.c].num[tip.r])}</em></span>{g && <span>{g.name} <em>{d.by.names[d.by.code[tip.r]]}</em></span>}</div>}
        </>}
      </div>
      <footer><span>{mode === 'rows' ? '한 줄이 한 행입니다. 비슷한 행끼리 가까이 놓았어요.' : '칸의 숫자는 집단의 평균입니다.'} 색은 열마다 그 열의 평균과 견준 것이에요.{all.length > 40 ? ` 열이 많아 앞의 40개만 그렸어요.` : ''}</span></footer>
    </div>
  )
}

export function SilhouetteView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const parts: { name: string; k: number; v: number[]; ids: number[] }[] = view.parts
  const hot = useLinked(view.rows)
  const lo = Math.min(0, ...parts.map(p => p.v[p.v.length - 1])), e: [number, number] = [lo < 0 ? lo - 0.05 : 0, Math.max(0.5, ...parts.map(p => p.v[0])) + 0.03]
  const L = Math.min(140, 26 + Math.max(50, ...parts.map(p => wide(p.name))))
  const H = Math.max(h - 1, parts.length * 46 + 50), gap = 10, room = H - 48 - gap * parts.length
  // 아주 작은 묶음도 이름이 들어갈 높이는 갖게 한다.
  const flex = room - parts.length * 30
  const xs = (v: number) => L + ((v - e[0]) / (e[1] - e[0])) * (w - L - 20)
  let y = 8
  const wrong = parts.reduce((a, p) => a + p.v.filter(v => v < 0).length, 0)
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="묶음" value={view.col} options={view.options} onChange={col => set({ col })} />
        <div className="looks in"><Check label="숫자 크기 맞추기" on={s.scale} set={scale => set({ scale })} /></div>
      </div>
      <div className="plot scroll" ref={ref}>
        {w > 180 && <svg width={w} height={H} role="img" aria-label="실루엣 그림">
          <g className="axes">{ticks(e[0], e[1], w / 90).map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={6} y2={H - 40} style={v === 0 ? { stroke: '#9aa1b3' } : undefined} /><text x={xs(v)} y={H - 24} textAnchor="middle">{fmt(v)}</text></g>)}<text className="name" x={(L + w) / 2} y={H - 5} textAnchor="middle">실루엣</text></g>
          {parts.map(p => {
            const top = y, hh = 30 + (flex * p.v.length) / view.used, r = hh / p.v.length
            y += hh + gap
            return <g key={p.name}><title>{`${p.name} ${p.v.length.toLocaleString()}행\n평균 ${fmt(mean(p.v), 3)}`}</title>
              <path d={`M${xs(0)} ${top}${p.v.map((v, i) => `H${xs(v).toFixed(1)}V${(top + (i + 1) * r).toFixed(2)}`).join('')}H${xs(0)}Z`} fill={paint(p.k)} opacity={hot ? 0.3 : 1} />
              {hot && p.v.map((v, i) => hot.has(p.ids[i]) && <rect key={i} x={Math.min(xs(0), xs(v))} y={top + i * r} width={Math.max(2, Math.abs(xs(v) - xs(0)))} height={Math.max(1.5, r)} fill={paint(p.k)} />)}
              <text className="label" x={L - 10} y={top + hh / 2} textAnchor="end">{p.name}</text><text className="sub-label" x={L - 10} y={top + hh / 2 + 16} textAnchor="end">평균 {mean(p.v).toFixed(2)}</text></g>
          })}
          <line x1={xs(view.mean)} x2={xs(view.mean)} y1={4} y2={H - 40} stroke="#1f2547" strokeWidth="2" strokeDasharray="6 5" />
        </svg>}
      </div>
      <footer><span>1에 가까울수록 제 묶음에 잘 어울립니다. 점선은 전체 평균 <b>{view.mean.toFixed(2)}</b>이에요.</span>{wrong > 0 && <span>0보다 작은 <b>{wrong.toLocaleString()}행</b>은 다른 묶음에 더 가까워요.</span>}{view.used < view.all && <span>행이 많아 {view.used.toLocaleString()}행을 뽑아 계산했어요.</span>}</footer>
    </div>
  )
}

export function RocView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [at, setAt] = useState<number>(s.at)
  const wait = useRef(0)
  useEffect(() => setAt(s.at), [s.at])
  const runs: { name: string; auc: number; curve: [number, number, number][] }[] = view.runs
  const side = Math.max(60, Math.min(w - pad.l - pad.r - 8, h - 60)), x0 = Math.max(pad.l, (w - side) / 2 + 14)
  const xs = (v: number) => x0 + v * side, ys = (v: number) => 10 + (1 - v) * side
  // 부동소수 오차로 기준과 같은 확률이 빠지지 않게 조금 여유를 둔다.
  const spot = (c: [number, number, number][]) => c.findLast(p => p[2] >= at - 1e-9) ?? c[0]
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`
  return (
    <div className="body flush">
      <div className="controls">
        <Pick label="찾으려는 범주" value={view.cls} options={view.cats} onChange={cls => set({ cls })} />
        <label className="field slide grow"><span>기준 확률<output>{at.toFixed(2)}</output></span><input type="range" aria-label="기준 확률" min={0} max={1} step={0.01} value={at} onChange={e => { const v = +e.target.value; setAt(v); clearTimeout(wait.current); wait.current = window.setTimeout(() => set({ at: v }), 300) }} /></label>
      </div>
      <div className="plot" ref={ref} style={{ touchAction: 'auto' }}>
        {w > 150 && h > 120 && <svg width={w} height={h} role="img" aria-label={`${view.cls}의 ROC 곡선`}>
          <g className="axes">{[0, 0.2, 0.4, 0.6, 0.8, 1].map(v => <g key={v}><line x1={xs(v)} x2={xs(v)} y1={ys(1)} y2={ys(0)} /><line x1={xs(0)} x2={xs(1)} y1={ys(v)} y2={ys(v)} /><text x={xs(v)} y={ys(0) + 17} textAnchor="middle">{v}</text><text x={xs(0) - 8} y={ys(v) + 4} textAnchor="end">{v}</text></g>)}
            <text className="name" x={xs(0.5)} y={ys(0) + 38} textAnchor="middle">거짓 경보율</text><text className="name" transform={`translate(${x0 - 38} ${ys(0.5)}) rotate(-90)`} textAnchor="middle">찾아낸 비율</text></g>
          <line x1={xs(0)} y1={ys(0)} x2={xs(1)} y2={ys(1)} stroke="#9aa1b3" strokeWidth="1.5" strokeDasharray="5 5" />
          {runs.map((r, i) => <path key={i} d={`M${r.curve.map(p => `${xs(p[0]).toFixed(1)} ${ys(p[1]).toFixed(1)}`).join('L')}`} fill="none" stroke={paint(i)} strokeWidth="3" strokeLinejoin="round" />)}
          {runs.map((r, i) => { const p = spot(r.curve); return <circle key={i} cx={xs(p[0])} cy={ys(p[1])} r="7" fill={paint(i)} stroke="#fff" strokeWidth="2.5" /> })}
        </svg>}
      </div>
      <div className="xs under"><table className="centers"><thead><tr><th>모델</th><th>AUC</th><th>찾아낸 비율</th><th>거짓 경보율</th></tr></thead>
        <tbody>{runs.map((r, i) => { const p = spot(r.curve); return <tr key={i}><th><i style={{ background: paint(i) }} />{r.name}</th><td>{r.auc.toFixed(3)}</td><td>{pct(p[1])} <small>{Math.round(p[1] * view.pos)}/{view.pos}</small></td><td>{pct(p[0])} <small>{Math.round(p[0] * view.neg)}/{view.neg}</small></td></tr> })}</tbody></table></div>
      <footer><span>확률이 기준 이상이면 "{view.cls}"{josa(view.cls, '이라고', '라고').slice(view.cls.length)} 답할 때의 결과입니다. 왼쪽 위에 가까울수록 좋고, 점선은 찍어서 맞히는 수준이에요.</span>{view.cover.used < view.cover.total && <span><b>{partly(view.cover).slice(3)}</b>만 평가한 결과입니다.</span>}</footer>
    </div>
  )
}

export function ImportanceView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  if (view.held) return <div className="body"><CoverNote id={id} cover={view.cover} held what="데이터" /></div>
  const list: { name: string; drop: number; sd: number }[] = view.list
  const most = Math.max(1e-9, ...list.map(x => x.drop + x.sd)), least = Math.min(0, ...list.map(x => x.drop - x.sd))
  const at = (v: number) => ((v - least) / (most - least)) * 100
  const score = view.kind === 'cat' ? '정확도' : 'R²'
  const useless = list.filter(x => x.drop <= x.sd * 0.5 || x.drop <= 0)
  return (
    <div className="body">
      <div className="controls bare">
        {view.names.length > 1 && <Pick label="모델" value={String(view.at)} options={view.names.map((n: string, i: number) => [String(i), n] as [string, string])} onChange={v => set({ run: +v })} />}
        <Slide label="섞어 보는 횟수" value={s.repeats} min={1} max={20} show={x => `${x}번`} onChange={repeats => set({ repeats })} />
      </div>
      <CoverNote id={id} cover={view.cover} what="데이터" />
      <p className="lead"><b>{view.names[view.at]}</b>의 {score}는 <b>{view.base.toFixed(3)}</b>입니다. 속성 하나를 뒤섞었을 때 이 점수가 얼마나 떨어지는지 쟀어요.</p>
      <ul className="weighs">{list.map(x => <li key={x.name} title={`${x.name}: ${x.drop.toFixed(4)} ± ${x.sd.toFixed(4)}`}><span>{x.name}</span>
        <div><i style={{ left: `${at(Math.min(0, x.drop))}%`, width: `${at(Math.max(0, x.drop)) - at(Math.min(0, x.drop))}%` }} className={x.drop < 0 ? 'neg' : ''} />{x.sd > 0 && <u style={{ left: `${at(x.drop - x.sd)}%`, width: `${at(x.drop + x.sd) - at(x.drop - x.sd)}%` }} />}</div><b>{x.drop.toFixed(3)}</b></li>)}</ul>
      <p className="note">{useless.length && useless.length < list.length ? <><b>{useless.slice(0, 4).map(x => x.name).join(', ')}{useless.length > 4 ? ` 등 ${useless.length}개` : ''}</b>{josa(useless.length > 4 ? '개' : useless[useless.length - 1].name, '은', '는').slice(-1)} 섞어도 점수가 거의 그대로라서, 이 모델은 별로 쓰지 않는 속성입니다. </> : null}서로 닮은 속성이 여럿이면 하나를 섞어도 다른 것이 대신해서 둘 다 낮게 나올 수 있어요.{view.used < view.cover.used ? ` 행이 많아 ${view.used.toLocaleString()}행으로 쟀습니다.` : ''}</p>
    </div>
  )
}
