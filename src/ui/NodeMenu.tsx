import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Copy, PanelTopOpen, Pencil, Trash2, Unlink } from 'lucide-react'
import { NOTE } from '../core/notes'
import { SPEC } from '../engine/widgets'
import { duplicate, openWindow, removeItems, toast, useStore } from '../store'

export interface NodeMenuAt { x: number; y: number; ids: string[] }

/** 캔버스의 위젯을 오른쪽 클릭하거나 길게 눌렀을 때 열리는 메뉴. */
export function NodeMenu({ at, close }: { at: NodeMenuAt; close: () => void }) {
  const { nodes, edges, notes } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: at.x, top: at.y })
  const mine = nodes.filter(n => at.ids.includes(n.id))
  const memos = notes.filter(n => at.ids.includes(n.id))
  const count = mine.length + memos.length
  const links = edges.filter(e => at.ids.includes(e.from) || at.ids.includes(e.to)).map(e => e.id)
  const one = count === 1 ? mine[0] : null, memo = count === 1 ? memos[0] : null
  const what = !mine.length ? '메모' : memos.length ? '위젯과 메모' : '위젯'
  const many = count > 1 ? ` ${count}개` : ''
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect()
    setPos({ left: Math.max(8, Math.min(at.x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(at.y, innerHeight - r.height - 8)) })
    box.current!.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }, [at])
  useEffect(() => {
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close() }
    // 길게 눌러 연 뒤 손을 떼면 초점이 메뉴 밖으로 나가므로 Esc는 창 전체에서 듣는다.
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    addEventListener('pointerdown', off, true)
    addEventListener('keydown', esc, true)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', esc, true) }
  }, [close])
  if (!count) return null
  const item = (Icon: typeof Copy, name: string, key: string, run: () => void, o: { off?: boolean; del?: boolean } = {}) => (
    <button role="menuitem" className={o.del ? 'del' : ''} disabled={o.off} onClick={() => { close(); run() }}><Icon size={16} />{name}<kbd>{key}</kbd></button>
  )
  return (
    <div className="node-menu" role="menu" aria-label={`${what} 메뉴`} ref={box} style={pos} onContextMenu={e => e.preventDefault()}
      onKeyDown={e => {
        // 메뉴에 적힌 단축키는 메뉴가 열려 있어도 캔버스가 받아 처리한다.
        if (['Delete', 'Backspace', 'F2'].includes(e.key) || e.ctrlKey || e.metaKey) { if (!['Control', 'Meta'].includes(e.key)) close(); return }
        e.stopPropagation()
        if (e.key === 'Tab') { e.preventDefault(); close() }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')]
        all[(all.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
      }}>
      <p>{one ? one.title || SPEC[one.type].name : memo ? memo.text || NOTE[memo.kind].name : `${what} ${count}개 선택`}</p>
      {one && item(PanelTopOpen, '열기', '더블클릭', () => openWindow(one.id))}
      {one && item(Pencil, '이름 변경', 'F2', () => useStore.setState({ naming: one.id }))}
      {memo && item(Pencil, '내용 고치기', 'F2', () => useStore.setState({ naming: memo.id }))}
      {item(Copy, `복제${many}`, 'Ctrl+D', () => duplicate(at.ids))}
      {mine.length > 0 && item(Unlink, '연결 끊기', '', () => removeItems([], links), { off: !links.length })}
      <hr />
      {item(Trash2, `제거${many}`, 'Delete', () => { removeItems(at.ids, []); toast(`${what}${what === '메모' || memos.length ? '를' : '을'} 제거했어요. 위쪽 되돌리기로 살릴 수 있어요.`) }, { del: true })}
    </div>
  )
}
