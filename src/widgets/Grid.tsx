import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cell, type Column, type Table } from '../core/table'
import { extent } from '../core/stats'
import { paint, useSize } from './parts'

const H = 30
const BADGE = { feature: '', target: '목표', meta: '메타' } as const

/** 보이는 행만 그리는 표. 수만 행도 가볍게 넘길 수 있다. */
export function Grid({ t, selected, onSelect, mark }: { t: Table; selected?: Set<number>; onSelect?: (ids: number[]) => void; mark?: string[] }) {
  const [ref, { h }] = useSize<HTMLDivElement>()
  const [top, setTop] = useState(0)
  const [sort, setSort] = useState<{ c: string; d: 1 | -1 } | null>(null)
  const last = useRef(-1)
  const ranges = useMemo(() => new Map(t.cols.map(c => [c.name, c.kind === 'num' ? extent(c.num) : null])), [t])
  const order = useMemo(() => {
    const o = Array.from({ length: t.n }, (_, i) => i)
    const c = t.cols.find(c => c.name === sort?.c)
    if (!c || !sort) return o
    const empty = (i: number) => (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i]))
    return o.sort((a, b) => +empty(a) - +empty(b) || sort.d * (c.kind === 'text' ? c.text[a].localeCompare(c.text[b], 'ko') : c.num[a] - c.num[b]) || a - b)
  }, [t, sort])
  const from = Math.max(0, Math.floor(top / H) - 6)
  const to = Math.min(t.n, from + Math.ceil(h / H) + 12)
  const width = (c: Column) => Math.max(92, Math.min(200, 34 + [...c.name].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 13 : 7.5), 0) + (c.role === 'feature' ? 0 : 34)))
  const cols = `56px ${t.cols.map(c => `minmax(${width(c)}px, 1fr)`).join(' ')}`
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
      <div className="tr head" role="row" style={{ gridTemplateColumns: cols }}>
        <span role="columnheader" />
        {t.cols.map(c => (
          <button role="columnheader" key={c.name} className={`${c.role} ${mark?.includes(c.name) ? 'mark' : ''}`} title={`${c.name} 순서로 정렬`}
            onClick={() => setSort(s => (s?.c !== c.name ? { c: c.name, d: 1 } : s.d === 1 ? { c: c.name, d: -1 } : null))}>
            <b>{c.name}</b>{BADGE[c.role] && !mark?.includes(c.name) && <em>{BADGE[c.role]}</em>}{sort?.c === c.name && (sort.d === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
          </button>
        ))}
      </div>
      <div style={{ height: t.n * H, position: 'relative' }}>
        {order.slice(from, to).map((i, k) => (
          <div role="row" key={i} tabIndex={onSelect ? 0 : undefined} aria-selected={onSelect ? !!selected?.has(t.ids[i]) : undefined} className="tr" style={{ gridTemplateColumns: cols, top: (from + k) * H }}
            onClick={e => pick(from + k, e)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); pick(from + k, e) } }}>
            <span className="no">{t.ids[i] + 1}</span>
            {t.cols.map(c => {
              const v = cell(c, i)
              const r = ranges.get(c.name)
              if (v === '') return <span key={c.name} className="na">비어 있음</span>
              if (c.kind === 'cat') return <span key={c.name}><i style={{ background: c.role === 'feature' ? '#c3c8d2' : paint(c.num[i]) }} />{v}</span>
              if (r) return <span key={c.name} className="num" style={{ '--w': `${r[1] > r[0] ? ((c.num[i] - r[0]) / (r[1] - r[0])) * 100 : 0}%` } as React.CSSProperties}>{mark?.includes(c.name) ? c.num[i].toFixed(3).replace(/\.?0+$/, '') : v}</span>
              return <span key={c.name} title={v}>{v}</span>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
