import { Component, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { SPEC } from '../engine/widgets'
import { useLinked } from '../widgets/parts'
import type { Table } from '../core/table'
import { closeWindow, highlight, openWindow, placeWindow, rename, useStore, type Win } from '../store'
import { VIEWS } from '../widgets'
import { About } from '../widgets/Frame'
import { COLOR, Mini, Tile } from './icons'

/** 한 창에서 난 오류가 앱 전체를 멈추지 않게 막는다. */
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? <p className="alert" role="alert">이 창을 그리는 중에 문제가 생겼습니다. 창을 닫고 다시 열거나 되돌리기를 눌러 주세요.</p> : this.props.children }
}

export function Windows() {
  const windows = useStore(s => s.windows)
  // DOM 순서를 고정해야 앞으로 가져올 때 입력 중이던 칸이 유지된다.
  return <>{[...windows].sort((a, b) => a.id.localeCompare(b.id)).map(w => <Window key={w.id} w={w} z={windows.indexOf(w)} />)}</>
}

/** 누른 채 움직이는 동안 콜백을 부른다. */
function drag(e: React.PointerEvent, move: (dx: number, dy: number) => void) {
  if (e.button) return
  e.preventDefault()
  const { clientX, clientY } = e
  const on = (v: PointerEvent) => move(v.clientX - clientX, v.clientY - clientY)
  const off = () => { removeEventListener('pointermove', on); removeEventListener('pointerup', off); removeEventListener('pointercancel', off) }
  addEventListener('pointermove', on)
  addEventListener('pointerup', off)
  addEventListener('pointercancel', off)
}

/** 다른 창에서 고른 행이 이 창에도 있으면 어디서 고른 몇 행인지 알린다. */
function Together({ id, rows, own }: { id: string; rows: Table; own: boolean }) {
  const l = useStore(s => s.linked), from = useStore(s => s.nodes.find(n => n.id === s.linked?.from))
  const hot = useLinked(rows)
  if (!hot || !l || !from || (own && l.from === id)) return null
  const all = new Set(l.ids).size
  return <div className="together" role="status"><i /><span>{l.from === id ? '고른' : `${from.title || SPEC[from.type].name}에서 고른`}</span><b>{all > hot.size ? `${all.toLocaleString()}행 중 ${hot.size.toLocaleString()}행` : `${hot.size.toLocaleString()}행`}</b><button aria-label="강조 끄기" title="강조 끄기" onClick={() => highlight(id, undefined, [])}><X size={15} /></button></div>
}

function Window({ w, z }: { w: Win; z: number }) {
  const node = useStore(s => s.nodes.find(n => n.id === w.id))
  const state = useStore(s => s.results[w.id])
  if (!node) return null
  const spec = SPEC[node.type]
  const View = VIEWS[node.type]
  const front = () => { const l = useStore.getState().windows; if (l[l.length - 1].id !== w.id) openWindow(w.id) }
  const always = ['file', 'dataset', 'input', 'paint', 'tree', 'knn', 'logistic', 'linear', 'forest', 'bayes', 'svm', 'neural', 'test'].includes(node.type)
  return (
    <section className="win" role="dialog" aria-label={node.title || spec.name} onPointerDownCapture={front} onKeyDown={e => { if (e.key === 'Escape') closeWindow(w.id) }}
      style={{ left: w.x, top: w.y, width: w.w, height: w.h, zIndex: 10 + z, '--c': COLOR[spec.cat] } as React.CSSProperties}>
      <header onPointerDown={e => {
        if ((e.target as HTMLElement).closest('input, button')) return
        const area = document.querySelector('.stage')!.getBoundingClientRect()
        drag(e, (dx, dy) => placeWindow(w.id, { x: Math.max(80 - w.w, Math.min(area.width - 80, w.x + dx)), y: Math.max(0, Math.min(area.height - 44, w.y + dy)) }))
      }}>
        <Mini type={node.type} size={28} />
        <input aria-label="위젯 이름" value={node.title ?? spec.name} onChange={e => rename(node.id, e.target.value, true)} onBlur={e => rename(node.id, e.target.value)} spellCheck={false} />
        <small>{spec.en}</small>
        {(state?.view?.rows ?? state?.view?.table) && <Together id={node.id} rows={state!.view.rows ?? state!.view.table} own={!!node.settings.sel} />}
        <button onClick={() => closeWindow(w.id)} aria-label="닫기"><X size={18} /></button>
      </header>
      {state?.status === 'error' && <p className="alert" role="alert">{state.summary}</p>}
      {state?.status === 'waiting' && !always && <div className="empty"><Tile type={node.type} ready={false} /><p>{state.summary}</p><small>{spec.hint}</small></div>}
      {(always || (state?.view && state.status !== 'error' && state.status !== 'waiting')) && <Guard><About.Provider value={state?.status === 'error' || state?.status === 'waiting' ? undefined : state?.about}><View id={node.id} s={node.settings} view={state?.status === 'error' ? undefined : state?.view} /></About.Provider></Guard>}
      <span className="grip" onPointerDown={e => drag(e, (dx, dy) => placeWindow(w.id, { w: Math.max(300, w.w + dx), h: Math.max(220, w.h + dy) }))} />
    </section>
  )
}
