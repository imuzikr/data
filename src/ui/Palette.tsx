import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useReactFlow } from '@xyflow/react'
import { ChevronDown, PanelLeftClose, Search, Shapes, X } from 'lucide-react'
import { CATEGORIES, WIDGETS, type WidgetSpec } from '../engine/widgets'
import { addWidget, useStore } from '../store'
import { loadFolded, saveFolded } from '../storage'
import { COLOR, Tile } from './icons'

export const matches = (w: WidgetSpec, q: string) => `${w.name} ${w.en} ${w.hint}`.toLowerCase().replaceAll(' ', '').includes(q.trim().toLowerCase().replaceAll(' ', ''))

export function Palette() {
  const [q, setQ] = useState('')
  const [tip, setTip] = useState<WidgetSpec | null>(null)
  const [open, setOpen] = useState(false)
  const [folded, setFolded] = useState(loadFolded)
  const fold = (id: string) => {
    const next = folded.includes(id) ? folded.filter(f => f !== id) : [...folded, id]
    setFolded(next)
    saveFolded(next)
  }
  const flow = useReactFlow()
  const add = (type: string) => {
    const r = document.querySelector('.stage')!.getBoundingClientRect()
    const c = flow.screenToFlowPosition({ x: r.left + r.width * 0.42, y: r.top + r.height * 0.45 })
    let { x, y } = { x: Math.round(c.x - 60), y: Math.round(c.y - 40) }
    const { nodes } = useStore.getState()
    while (nodes.some(n => Math.abs(n.x - x) < 90 && Math.abs(n.y - y) < 90)) { x += 45; y += 95 }
    addWidget(type, x, y)
    setOpen(false)
  }
  const found = WIDGETS.filter(w => matches(w, q))
  const finding = !!q.trim()
  const groups = CATEGORIES.flatMap(c => { const items = found.filter(w => w.cat === c.id); return items.length ? [[c, items] as const] : [] })
  // 분류 이름은 위나 아래에 차례로 쌓여 늘 보인다. far는 이름만 쌓여 있고 그 위젯은 바로 밑에 없는 분류다.
  const shelf = useRef<HTMLDivElement>(null)
  const [far, setFar] = useState<string[]>([])
  const [at, setAt] = useState('')
  const jumped = useRef(0), want = useRef('')
  const parts = (id: string) => { const el = shelf.current!; return [el.querySelector<HTMLElement>(`[data-cat="${id}"]`)!, el.querySelector<HTMLElement>(`[data-items="${id}"]`)!] as const }
  const goal = (id: string) => { const el = shelf.current!, [h, d] = parts(id); return Math.min(el.scrollHeight - el.clientHeight, d.offsetTop - h.offsetHeight - (parseFloat(getComputedStyle(h).top) || 0)) }
  /** 그 분류의 위젯이 쌓인 이름에 가리지 않고 모두 보이는지. */
  const whole = (id: string) => {
    if (!shelf.current || !groups.some(([c]) => c.id === id)) return false
    const [h, d] = parts(id), b = d.getBoundingClientRect(), below = parseFloat(getComputedStyle(h).bottom) || 0
    return b.top >= h.getBoundingClientRect().bottom - 3 && b.bottom <= shelf.current.getBoundingClientRect().bottom - below + 3
  }
  const look = () => {
    if (!shelf.current) return
    const next = groups.filter(([c]) => { const [h, d] = parts(c.id); return Math.abs(d.getBoundingClientRect().top - h.getBoundingClientRect().bottom) > 3 }).map(([c]) => c.id)
    setFar(f => (f.join() === next.join() ? f : next))
    const top = shelf.current.getBoundingClientRect().top + 60, now = groups.findLast(([c]) => parts(c.id)[1].getBoundingClientRect().top <= top) ?? groups[0]
    // 끝까지 내려가 더 올릴 수 없는 분류는 방금 고른 것을 따른다.
    setAt(whole(want.current) ? want.current : now?.[0].id ?? '')
  }
  useLayoutEffect(look, [q, folded, open])
  const go = (id: string) => {
    flushSync(() => { if (!finding && folded.includes(id)) fold(id) })
    jumped.current = Date.now()
    want.current = id
    look()
    shelf.current!.scrollTo({ top: goal(id), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  /** 위젯이 가려 있으면 그 위젯으로 가고, 이미 다 보이면(또는 더 보일 것이 없으면) 접는다. */
  const tap = (id: string, shown: boolean) => {
    // 두 번 잇달아 눌러서, 가자마자 접히는 일을 막는다.
    if (Date.now() - jumped.current < 600) return
    if (!shown || far.includes(id) || (!whole(id) && Math.abs(shelf.current!.scrollTop - goal(id)) > 3)) go(id)
    else if (!finding) fold(id)
  }
  return (
    <>
      <button className="palette-open" onClick={() => setOpen(true)}><Shapes size={20} />위젯</button>
      {open && <div className="palette-back" onClick={() => setOpen(false)} />}
      <aside className={open ? 'palette open' : 'palette'} aria-label="위젯 상자" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
        <div className="palette-top"><label className="search"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="위젯 찾기" aria-label="위젯 찾기" />
          {q && <button onClick={() => setQ('')} aria-label="검색어 지우기"><X size={16} /></button>}
        </label><button className="palette-close" onClick={() => setOpen(false)} aria-label="위젯 목록 닫기"><PanelLeftClose size={19} />닫기</button></div>
        {groups.length > 1 && <nav className="jump" aria-label="카테고리">{groups.map(([c]) => <button key={c.id} style={{ '--c': COLOR[c.id] } as React.CSSProperties} aria-current={at === c.id || undefined} onClick={() => go(c.id)}>{c.name}</button>)}</nav>}
        <div className="shelf" ref={shelf} onScroll={look} style={{ '--n': groups.length } as React.CSSProperties}>
          {groups.map(([c, items], i) => {
            // 찾는 동안에는 접어 둔 분류의 위젯도 보여 준다.
            const shown = finding || !folded.includes(c.id)
            const away = far.includes(c.id)
            return (
              <Fragment key={c.id}>
                <h2 data-cat={c.id} className={away ? 'far' : ''} style={{ '--c': COLOR[c.id], '--i': i } as React.CSSProperties}><button aria-expanded={shown} title={away ? `${c.name} 위젯으로 가기` : undefined} onClick={() => tap(c.id, shown)}><ChevronDown size={16} />{c.name}<small>{items.length}</small></button></h2>
                <div className="items" data-items={c.id}>
                  {shown && items.map(w => (
                    <button key={w.type} draggable onClick={() => add(w.type)} onPointerEnter={() => setTip(w)} onFocus={() => setTip(w)}
                      onDragStart={e => { e.dataTransfer.setData('application/x-dstudio', w.type); e.dataTransfer.effectAllowed = 'copy'; const b = e.currentTarget.querySelector('img')!; e.dataTransfer.setDragImage(b, 22, 22) }}>
                      <Tile type={w.type} size={44} flat />{w.name.includes(' (') ? <span>{w.name.split(' (')[0]} <small>({w.name.split(' (')[1]}</small></span> : <span>{w.name.replace('그래프', '')}{w.name.endsWith('그래프') && <><wbr />그래프</>}</span>}
                    </button>
                  ))}
                </div>
              </Fragment>
            )
          })}
          {!found.length && <p className="none">"{q}"에 맞는 위젯이 없어요.</p>}
        </div>
        <p className="tip">{tip ? <><b>{tip.name}</b> {!tip.name.includes(tip.en) && <small>{tip.en}</small>}<br />{tip.hint}</> : <>위젯을 캔버스에 놓고 선으로 이으세요.<br />위젯 오른쪽 클릭: 이름 변경, 제거<br />빈 곳 끌기: 여러 개 선택<br />오른쪽 버튼 끌기: 화면 이동</>}</p>
      </aside>
    </>
  )
}
