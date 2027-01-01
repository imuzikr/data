import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Column, Table } from '../core/table'
import { features, target } from '../core/table'
import { panelable, type Panel } from '../core/split'
import { hold } from '../core/play'
import type { Settings } from '../engine/types'
import { highlight, setSettings, useStore } from '../store'

export interface ViewProps { id: string; s: Settings; view: any }
export const PALETTE = ['#2e86de', '#ef8e1b', '#1f9a7c', '#dd4f78', '#7a5bd0', '#0fa3b8', '#a8812a', '#6f7a8c', '#c2458f', '#5b8c2a']
export const paint = (k: number) => (Number.isNaN(k) || k < 0 ? '#b6bcc8' : PALETTE[k % PALETTE.length])
/** 옅은 파랑에서 짙은 파랑으로 이어지는 숫자용 색. */
export const ramp = (t: number) => (Number.isNaN(t) ? '#c9ccd3' : `color-mix(in oklab, #123f7a ${Math.round(t * 100)}%, #a9d3ff)`)

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    const read = () => set({ w: el.clientWidth, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

export function Pick({ label, value, onChange, options, none }: { label: string; value: string; onChange: (v: string) => void; options: (string | [string, string])[]; none?: string }) {
  return (
    <label className="field"><span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {none !== undefined && <option value="">{none}</option>}
        {options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t}</option> })}
      </select>
    </label>
  )
}

export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="field" role="group" aria-label={label}><span>{label}</span>
      <div className="seg">{options.map(([v, t]) => <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>
    </div>
  )
}

/** 끄는 동안에는 숫자만 바꾸고, 잠깐 멈추면 계산에 반영한다. */
export function Slide({ label, value, min, max, step = 1, onChange, help, show = String, log }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; help?: ReactNode; show?: (v: number) => string; log?: boolean }) {
  const [v, set] = useState(value)
  const t = useRef(0)
  useEffect(() => set(value), [value])
  const to = (x: number) => (log ? +(10 ** x).toPrecision(2) : x)
  return (
    <label className="field slide"><span>{label}<output>{show(v)}</output></span>
      <input type="range" min={log ? Math.log10(min) : min} max={log ? Math.log10(max) : max} step={log ? 0.25 : step} value={log ? Math.log10(v) : v}
        onChange={e => { const x = to(+e.target.value); set(x); clearTimeout(t.current); t.current = window.setTimeout(() => onChange(x), 180) }} />
      {help && <small>{help}</small>}
    </label>
  )
}

export const Check = ({ label, on, off, set }: { label: string; on: boolean; off?: boolean; set: (v: boolean) => void }) => (
  <label className={off ? 'tick off' : 'tick'}><input type="checkbox" checked={on} disabled={off} onChange={e => set(e.target.checked)} />{label}</label>
)

export const useSet = (id: string) => useCallback((p: Settings) => setSettings(id, p), [id])
type Rows = globalThis.Pick<Table, 'ids' | 'n' | 'root'>
/** 다른 창에서 고른 행 가운데 이 표에도 있는 것. 하나도 없거나 모두 해당하면 강조할 것이 없으므로 null */
export function useLinked(t?: Rows): Set<number> | null {
  const l = useStore(s => s.linked)
  return useMemo(() => {
    if (!l || !t?.root || l.root !== t.root) return null
    const want = new Set(l.ids), have = new Set<number>()
    let n = 0
    for (let i = 0; i < t.n; i++) if (want.has(t.ids[i])) { have.add(t.ids[i]); n++ }
    return n && n < t.n ? have : null
  }, [l, t])
}
/** 그래프의 막대나 상자를 눌러 그 행들을 고른다. Shift를 누르면 더하고, 같은 것을 다시 누르면 푼다. */
export function pickRows(id: string, t: Rows, rows: number[], add: boolean) {
  const now = useStore.getState().linked, ids = [...new Set(rows.map(i => t.ids[i]))]
  const old = now?.root === t.root ? now!.ids : []
  const had = new Set(old)
  const all = ids.every(i => had.has(i))
  highlight(id, t.root, add ? (all ? old.filter(i => !ids.includes(i)) : [...new Set([...old, ...ids])]) : all && had.size === ids.length ? [] : ids)
}
/** 강조한 행을 값의 자리에 찍는 점. 겹치지 않게 옆으로 조금씩 흩는다. */
export const Spots = ({ list }: { list: { key: number; x: number; y: number }[] }) => <g className={list.length > 60 ? 'spots many' : 'spots'}>{list.slice(0, 600).map(p => <circle key={p.key} cx={p.x} cy={p.y} r="4.5" />)}</g>

/** 나란히 보기의 제목과 눈금. 눈금 글자는 왼쪽 끝과 맨 아래 그래프에만 적어 자리를 아낀다. */
export const PanelName = ({ p, name, n }: { p: Panel; name: string; n?: number }) => {
  const room = p.r - p.l, tail = n === undefined ? '' : ` ${n.toLocaleString()}행`
  let cut = name
  while (cut.length > 1 && [...cut + tail].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 13.5 : 8), 0) > room) cut = cut.slice(0, -1)
  return <text className="panel-name" x={p.l + 1} y={p.t - 8}>{cut === name ? name : `${cut.slice(0, -1)}…`}<tspan>{tail}</tspan><title>{name}</title></text>
}
export const SplitPick = ({ t, value, onChange }: { t: Table; value?: string; onChange: (v: string) => void }) => {
  const list = useMemo(() => panelable(t).map(c => c.name), [t])
  return list.length ? <Pick label="나란히 보기" value={value && list.includes(value) ? value : ''} none="한 그래프로" options={list} onChange={onChange} /> : null
}
/**
 * 슬라이더를 움직이는 동안 축의 범위를 붙든다. 데이터에 맞춰 축이 함께 늘어나면 그래프가 그대로인 것처럼 보이기 때문이다.
 * 값이 범위를 벗어나거나 너무 작아질 때만 넉넉히 다시 잡는다.
 */
export function useHeld(key: string, now: [number, number]): [number, number] {
  const sliding = useStore(s => s.sliding), old = useRef({ key: '', e: now })
  const keep = sliding && old.current.key === key
  const e = keep ? hold(old.current.e, now) : now
  old.current = { key, e }
  return useMemo(() => e, [e[0], e[1]])
}

export const names = (t: Table, f: (c: Column) => boolean = () => true) => t.cols.filter(f).map(c => c.name)
export const byName = (t: Table, n?: string) => t.cols.find(c => c.name === n)
export const nums = (t: Table) => t.cols.filter(c => c.kind === 'num')
export const cats = (t: Table) => t.cols.filter(c => c.kind === 'cat')

/** 목표를 잘 드러내는 순서로 숫자 열을 늘어놓는다. 처음 여는 그래프의 축을 고를 때 쓴다. */
export function telling(t: Table): Column[] {
  const y = target(t)
  const list = features(t).filter(c => c.kind === 'num')
  if (!y) return list
  const score = (c: Column) => {
    const rows: number[] = []
    for (let i = 0; i < t.n; i++) if (!Number.isNaN(c.num[i]) && !Number.isNaN(y.num[i])) rows.push(i)
    const m = rows.reduce((s, i) => s + c.num[i], 0) / rows.length
    const total = rows.reduce((s, i) => s + (c.num[i] - m) ** 2, 0)
    if (!total) return 0
    if (y.kind === 'num') {
      const my = rows.reduce((s, i) => s + y.num[i], 0) / rows.length
      const xy = rows.reduce((s, i) => s + (c.num[i] - m) * (y.num[i] - my), 0)
      const yy = rows.reduce((s, i) => s + (y.num[i] - my) ** 2, 0)
      return yy ? (xy * xy) / (total * yy) : 0
    }
    let between = 0
    for (let k = 0; k < y.cats.length; k++) {
      const g = rows.filter(i => y.num[i] === k)
      if (g.length) between += g.length * (g.reduce((s, i) => s + c.num[i], 0) / g.length - m) ** 2
    }
    return between / total
  }
  return list.map(c => ({ c, s: score(c) })).sort((a, b) => b.s - a.s).map(x => x.c)
}

export const Legend = ({ col, on, off }: { col: Column; on?: (k: number | null) => void; off?: number | null }) => (
  <ul className="legend">{col.cats.map((c, k) => <li key={c} className={off != null && off !== k ? 'off' : ''} onPointerEnter={() => on?.(k)} onPointerLeave={() => on?.(null)}><i style={{ background: paint(k) }} />{c}</li>)}</ul>
)
