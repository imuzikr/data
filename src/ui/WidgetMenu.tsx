import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { SPEC, WIDGETS, pairings } from '../engine/widgets'
import { addNote, addWidget, useStore } from '../store'
import { PICKS } from '../core/notes'
import { COLOR, Mini } from './icons'
import { NotePicks, preset } from './Notes'
import { matches } from './Palette'

export function WidgetMenu() {
  const menu = useStore(s => s.menu)
  return menu && <Inner key={`${menu.sx},${menu.sy}`} />
}

function Inner() {
  const { menu, nodes } = useStore()
  const m = menu!
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const close = () => useStore.setState({ menu: null })
  const type = (id?: string) => nodes.find(n => n.id === id)?.type
  const from = type(m.from), to = type(m.to)
  const list = WIDGETS.filter(w => (!from || pairings(from, w.type).length) && (!to || pairings(w.type, to).length) && matches(w, q))
  const pick = (t: string) => { addWidget(t, m.x - (from ? 28 : to ? 92 : 60), m.y - 32, { from: m.from, to: m.to }); close() }
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close() }
    addEventListener('pointerdown', off, true)
    return () => removeEventListener('pointerdown', off, true)
  }, [])
  return (
    <div className="menu" ref={box} role="dialog" aria-label="위젯 고르기" style={{ left: Math.max(8, Math.min(m.sx, innerWidth - 268)), top: Math.max(8, Math.min(m.sy, innerHeight - (from || to ? 380 : 440))) }}
      onKeyDown={e => {
        if (e.key === 'Escape') close()
        else if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, list.length - 1)) }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)) }
        else if (e.key === 'Enter' && list[at] && !e.nativeEvent.isComposing) { e.preventDefault(); pick(list[at].type) }
      }}>
      <label className="search"><Search size={17} /><input autoFocus value={q} onChange={e => { setQ(e.target.value); setAt(0) }} placeholder={from ? `[${SPEC[from].name}] 다음에 이을 위젯` : to ? `[${SPEC[to].name}] 앞에 이을 위젯` : '어떤 위젯을 놓을까요?'} aria-label="위젯 찾기" /></label>
      <ul>
        {list.map((w, i) => (
          <li key={w.type}><button className={i === at ? 'on' : ''} style={{ '--c': COLOR[w.cat] } as React.CSSProperties} onPointerEnter={() => setAt(i)} onClick={() => pick(w.type)}>
            <Mini type={w.type} size={34} /><span><b>{w.name}</b><small>{w.hint}</small></span></button></li>
        ))}
        {!list.length && <li className="none">맞는 위젯이 없어요.</li>}
      </ul>
      {!from && !to && !q && <div className="adds row" role="group" aria-label="메모 종류"><NotePicks pick={k => addNote(PICKS[k].kind, m.x, m.y, undefined, preset(k))} /></div>}
    </div>
  )
}
