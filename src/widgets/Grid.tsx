import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cell, fmt, type Column, type Table } from '../core/table'
import { extent } from '../core/stats'
import { paint, useLinked, useSize } from './parts'

const H = 30
const BADGE = { feature: '', target: '목표', meta: '메타' } as const

/** 기본 모양 대신 직접 그리는 열 */
export interface Drawn { title: string; width: number; cls: string; cell: (i: number) => ReactNode }

/** 글자 수로 어림한 폭(px) */
export const wide = (s: string) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 13 : 7.8), 0)
/** 계산해서 나온 긴 소수는 줄여 보여 준다. */
const show = (c: Column, i: number) => { const v = cell(c, i); return c.kind === 'num' && v.length > 9 ? fmt(c.num[i], 6) : v }
const clamp = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)))

/** 보이는 행만 그리는 표. 수만 행도 가볍게 넘길 수 있다. */
export interface Sort { c: string; d: 1 | -1 }
export function Grid({ t, selected, onSelect, drawn, bars = true, tint, order: held }: { t: Table; selected?: Set<number>; onSelect?: (ids: number[]) => void; drawn?: Map<string, Drawn>; /** 숫자 아래에 크기를 막대로 그린다 */ bars?: boolean; /** 행마다 옅게 깔 색 */ tint?: (i: number) => string | undefined; /** 정렬을 밖에서 쥘 때 */ order?: [Sort | null, (s: Sort | null) => void] }) {
  const [ref, { h }] = useSize<HTMLDivElement>()
  const [top, setTop] = useState(0)
  const own = useState<Sort | null>(null), [sort, setSort] = held ?? own
  const last = useRef(-1)
  const ranges = useMemo(() => new Map(t.cols.map(c => [c.name, c.kind === 'num' ? extent(c.num) : null])), [t])
  const order = useMemo(() => {
    const o = Array.from({ length: t.n }, (_, i) => i)
    const c = t.cols.find(c => c.name === sort?.c)
    if (!c || !sort) return o
    const empty = (i: number) => (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i]))
    return o.sort((a, b) => +empty(a) - +empty(b) || sort.d * (c.kind === 'text' ? c.text[a].localeCompare(c.text[b], 'ko') : c.num[a] - c.num[b]) || a - b)
  }, [t, sort])
  const hot = useLinked(t)
  // 다른 창에서 고른 행이 보이지 않으면 첫 행으로 옮겨 간다. 이 표에서 직접 고를 때는 움직이지 않는다.
  useEffect(() => {
    const el = ref.current
    if (!hot || !el || [...hot].every(i => selected?.has(i))) return
    const at = order.flatMap((i, k) => (hot.has(t.ids[i]) ? [k * H] : []))
    if (!at.some(y => y >= el.scrollTop && y < el.scrollTop + el.clientHeight - 2 * H)) el.scrollTo({ top: Math.max(0, at[0] - H) })
  }, [hot])
  const from = Math.max(0, Math.floor(top / H) - 6)
  const to = Math.min(t.n, from + Math.ceil(h / H) + 12)
  // 제목과 앞쪽 값이 들어갈 만큼만 넓힌다.
  const sizes = useMemo(() => t.cols.map(c => {
    const d = drawn?.get(c.name)
    if (d) return d.width
    let body = 0
    for (let i = 0; i < Math.min(t.n, 200); i++) body = Math.max(body, wide(show(c, i)))
    return clamp(Math.max(wide(c.name) + 34 + (c.role === 'feature' ? 0 : 34), body + (c.kind === 'cat' ? 38 : 24)), 64, 200)
  }), [t, drawn])
  const cols = `56px ${sizes.map(w => `minmax(${w}px, ${w}fr)`).join(' ')}`
  // 줄마다 내용에 따라 폭이 달라지지 않게 전체 폭을 숫자로 정한다.
  const full = `max(100%, ${sizes.reduce((a, w) => a + w, 56)}px)`
  const pick = (pos: number, e: React.MouseEvent | React.KeyboardEvent) => {
    if (!onSelect) return
    const id = t.ids[order[pos]]
    let next = new Set(selected)
    if (e.shiftKey && last.current >= 0) {
      const [a, b] = [Math.min(last.current, pos), Math.max(last.current, pos)]
      for (let i = a; i <= b; i++) next.add(t.ids[order[i]])
    } else if (next.has(id)) next.delete(id)
    else if (e.ctrlKey || e.metaKey) next.add(id)
    else next = new Set([id])
    last.current = pos
    onSelect([...next])
  }
  return (
    <div className="grid" ref={ref} role="table" aria-rowcount={t.n + 1} onScroll={e => setTop(e.currentTarget.scrollTop)}>
      <div className="tr head" role="row" style={{ gridTemplateColumns: cols, width: full }}>
        <span role="columnheader" />
        {t.cols.map(c => (
          <button role="columnheader" key={c.name} className={`${c.role} ${drawn?.get(c.name)?.cls ?? ''}`} title={`${c.name} 순서로 정렬`}
            onClick={() => setSort(sort?.c !== c.name ? { c: c.name, d: 1 } : sort.d === 1 ? { c: c.name, d: -1 } : null)}>
            <b>{drawn?.get(c.name)?.title ?? c.name}</b>{BADGE[c.role] && <em>{BADGE[c.role]}</em>}{sort?.c === c.name && (sort.d === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
          </button>
        ))}
      </div>
      <div style={{ height: t.n * H, position: 'relative' }}>
        {order.slice(from, to).map((i, k) => (
          <div role="row" key={i} tabIndex={onSelect ? 0 : undefined} aria-selected={onSelect ? !!selected?.has(t.ids[i]) : undefined} className={`tr ${hot?.has(t.ids[i]) ? 'hot' : ''} ${tint?.(i) ? 'tint' : ''}`} style={{ gridTemplateColumns: cols, width: full, top: (from + k) * H, '--tint': tint?.(i) } as React.CSSProperties}
            onClick={e => pick(from + k, e)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(from + k, e) } }}>
            <span className="no">{t.ids[i] + 1}</span>
            {t.cols.map(c => {
              const d = drawn?.get(c.name)
              if (d) return <span key={c.name} className={d.cls}>{d.cell(i)}</span>
              const v = show(c, i)
              const r = ranges.get(c.name)
              if (v === '') return <span key={c.name} className="na">비어 있음</span>
              if (c.kind === 'cat') return <span key={c.name}><i style={{ background: c.role === 'feature' ? '#c3c8d2' : paint(c.num[i]) }} />{v}</span>
              if (r) return <span key={c.name} className={bars ? 'num' : 'num flat'} title={cell(c, i)} style={{ '--w': `${r[1] > r[0] ? ((c.num[i] - r[0]) / (r[1] - r[0])) * 100 : 0}%` } as React.CSSProperties}>{v}</span>
              return <span key={c.name} title={v}>{v}</span>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
