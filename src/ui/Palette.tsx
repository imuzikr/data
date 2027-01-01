import { useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { Search, Shapes, X } from 'lucide-react'
import { CATEGORIES, WIDGETS, type WidgetSpec } from '../engine/widgets'
import { addWidget, useStore } from '../store'
import { Art, COLOR } from './icons'

export const matches = (w: WidgetSpec, q: string) => `${w.name} ${w.en} ${w.hint}`.toLowerCase().replaceAll(' ', '').includes(q.trim().toLowerCase().replaceAll(' ', ''))

export function Palette() {
  const [q, setQ] = useState('')
  const [tip, setTip] = useState<WidgetSpec | null>(null)
  const [open, setOpen] = useState(false)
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
  return (
    <>
      <button className="palette-open" onClick={() => setOpen(true)}><Shapes size={20} />위젯</button>
      <aside className={open ? 'palette open' : 'palette'} aria-label="위젯 상자">
        <label className="search"><Search size={17} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="위젯 찾기" aria-label="위젯 찾기" />
          {open && <button onClick={() => setOpen(false)} aria-label="닫기"><X size={18} /></button>}
        </label>
        <div className="shelf">
          {CATEGORIES.map(c => {
            const items = found.filter(w => w.cat === c.id)
            return items.length > 0 && (
              <section key={c.id} style={{ '--c': COLOR[c.id] } as React.CSSProperties}>
                <h2>{c.name}</h2>
                <div>
                  {items.map(w => (
                    <button key={w.type} draggable onClick={() => add(w.type)} onPointerEnter={() => setTip(w)} onFocus={() => setTip(w)}
                      onDragStart={e => { e.dataTransfer.setData('application/x-dstudio', w.type); e.dataTransfer.effectAllowed = 'copy'; const b = e.currentTarget.querySelector('i')!; e.dataTransfer.setDragImage(b, 21, 21) }}>
                      <i><Art type={w.type} size={22} /></i>{w.name}
                    </button>
                  ))}
                </div>
              </section>
            )
          })}
          {!found.length && <p className="none">"{q}"에 맞는 위젯이 없어요.</p>}
        </div>
        <p className="tip">{tip ? <><b>{tip.name}</b> <small>{tip.en}</small><br />{tip.hint}</> : <>위젯을 캔버스로 끌어다 놓고,<br />오른쪽 끝을 잡아 다음 위젯에 이으세요.</>}</p>
      </aside>
    </>
  )
}
