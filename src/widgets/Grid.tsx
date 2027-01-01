import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { cell, type Column, type Table } from '../core/table'
import { extent } from '../core/stats'
import { paint, useSize } from './parts'

const H = 30
const BADGE = { feature: '', target: '목표', meta: '메타' } as const

/** 여러 열을 한 제목 아래 묶는다. 첫 열은 예측값이고 나머지는 범주마다의 확률이다. */
export interface ColumnGroup { name: string; cols: string[]; labels: string[] }

/** 글자 수로 어림한 폭(px) */
const wide = (s: string) => [...s].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 13 : 7.8), 0)
const clamp = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v)))

/** 보이는 행만 그리는 표. 수만 행도 가볍게 넘길 수 있다. */
export function Grid({ t, selected, onSelect, groups = [] }: { t: Table; selected?: Set<number>; onSelect?: (ids: number[]) => void; groups?: ColumnGroup[] }) {
  const [ref, { h }] = useSize<HTMLDivElement>()
  const [top, setTop] = useState(0)
  const [sort, setSort] = useState<{ c: string; d: 1 | -1 } | null>(null)
  const last = useRef(-1)
  const ranges = useMemo(() => new Map(t.cols.map(c => [c.name, c.kind === 'num' ? extent(c.num) : null])), [t])
  const label = new Map(groups.flatMap(g => g.cols.map((c, k) => [c, { text: g.labels[k], prob: k > 0, first: k === 0 }] as const)))
  const order = useMemo(() => {
    const o = Array.from({ length: t.n }, (_, i) => i)
    const c = t.cols.find(c => c.name === sort?.c)
    if (!c || !sort) return o
    const empty = (i: number) => (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i]))
    return o.sort((a, b) => +empty(a) - +empty(b) || sort.d * (c.kind === 'text' ? c.text[a].localeCompare(c.text[b], 'ko') : c.num[a] - c.num[b]) || a - b)
  }, [t, sort])
  const from = Math.max(0, Math.floor(top / H) - 6)
  const to = Math.min(t.n, from + Math.ceil(h / H) + 12)
  // 제목과 앞쪽 값이 들어갈 만큼만 넓힌다. 확률은 숫자 하나뿐이라 더 좁게 둔다.
  const sizes = useMemo(() => {
    const w = new Map(t.cols.map(c => {
      const l = label.get(c.name)
      if (l?.prob) return [c.name, clamp(wide(l.text) * .9 + 14, 54, 84)]
      let body = 0
      if (!l || c.kind !== 'num') for (let i = 0; i < Math.min(t.n, 200); i++) body = Math.max(body, wide(cell(c, i)))
      return [c.name, clamp(Math.max(wide(l?.text ?? c.name) + 34 + (c.role === 'feature' || l ? 0 : 34), body + (c.kind === 'cat' ? 38 : 24)), 64, 200)]
    }))
    for (const g of groups) w.set(g.cols[0], Math.max(w.get(g.cols[0])!, Math.min(200, wide(g.name) + 24) - g.cols.slice(1).reduce((s, c) => s + w.get(c)!, 0)))
    return w
  }, [t, groups])
  const cols = `56px ${t.cols.map(c => { const w = sizes.get(c.name)!; return label.get(c.name)?.prob ? `${w}px` : `minmax(${w}px, ${w}fr)` }).join(' ')}`
  const look = (c: Column) => { const l = label.get(c.name); return l ? `mark ${l.prob ? 'prob' : ''} ${l.first ? 'first' : ''}` : '' }
  const rest = t.cols.length - label.size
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
        {groups.length > 0 && <>
          <span />
          {groups.map(g => <span key={g.name} className="group mark first" style={{ gridColumn: `span ${g.cols.length}` }} title={g.name}>{g.name}</span>)}
          {rest > 0 && <span className="group first" style={{ gridColumn: `span ${rest}` }}>원래 데이터</span>}
        </>}
        <span role="columnheader" />
        {t.cols.map(c => (
          <button role="columnheader" key={c.name} className={`${c.role} ${look(c)}`} title={`${c.name} 순서로 정렬`} aria-label={label.has(c.name) ? c.name : undefined}
            onClick={() => setSort(s => (s?.c !== c.name ? { c: c.name, d: 1 } : s.d === 1 ? { c: c.name, d: -1 } : null))}>
            <b>{label.get(c.name)?.text ?? c.name}</b>{BADGE[c.role] && !label.has(c.name) && <em>{BADGE[c.role]}</em>}{sort?.c === c.name && (sort.d === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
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
              const l = label.get(c.name)
              const r = l?.prob ? [0, 1] : ranges.get(c.name)
              if (v === '') return <span key={c.name} className={`na ${look(c)}`}>비어 있음</span>
              if (c.kind === 'cat') return <span key={c.name} className={look(c)}><i style={{ background: c.role === 'feature' ? '#c3c8d2' : paint(c.num[i]) }} />{v}</span>
              if (r) return <span key={c.name} className={`num ${look(c)}`} style={{ '--w': `${r[1] > r[0] ? ((c.num[i] - r[0]) / (r[1] - r[0])) * 100 : 0}%` } as React.CSSProperties}>{l?.prob ? c.num[i].toFixed(3) : l ? c.num[i].toFixed(3).replace(/\.?0+$/, '') : v}</span>
              return <span key={c.name} title={v}>{v}</span>
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
