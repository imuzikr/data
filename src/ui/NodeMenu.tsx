import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BoxSelect, ChevronsDownUp, ChevronsUpDown, Copy, CopyPlus, Group, Link2, Link2Off, LogOut, PanelTopOpen, Pencil, Scan, StickyNote, Trash2, Unlink } from 'lucide-react'
import { NOTE, canFold } from '../core/notes'
import { inside } from '../core/noteLayout'
import { SPEC } from '../engine/widgets'
import { attach, duplicate, foldNote, gather, inArea, openNote, openWindow, removeItems, toast, ungroup, useStore } from '../store'

export interface NodeMenuAt { x: number; y: number; ids: string[] }
/** 놓인 자리와 크기를 알아야 할 수 있는 일. 캔버스가 맡는다. */
export interface NodeActs { group: (ids: string[]) => void; memo: (widget: string) => void; fit: (area: string) => void; /** 영역 안에 있지만 묶이지 않은 것 */ loose: (area: string) => string[] }

/** 캔버스의 위젯을 오른쪽 클릭하거나 길게 눌렀을 때 열리는 메뉴. */
export function NodeMenu({ at, close, acts }: { at: NodeMenuAt; close: () => void; acts: NodeActs }) {
  const { nodes, edges, notes } = useStore()
  const [sure, setSure] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: at.x, top: at.y })
  const mine = nodes.filter(n => at.ids.includes(n.id))
  const memos = notes.filter(n => at.ids.includes(n.id))
  const count = mine.length + memos.length
  const links = edges.filter(e => at.ids.includes(e.from) || at.ids.includes(e.to)).map(e => e.id)
  const one = count === 1 ? mine[0] : null, memo = count === 1 ? memos[0] : null
  const area = memo?.kind === 'area' ? memo : null, held = area ? inside(area, notes) : []
  const beads = held.filter(i => nodes.some(n => n.id === i)), cut = edges.filter(e => held.includes(e.from) !== held.includes(e.to)).length
  const free = area && !area.collapsed ? acts.loose(area.id) : []
  const canGroup = !memos.some(m => m.kind === 'area'), home = at.ids.filter(i => inArea(i))
  const mark = memo && (memo.kind === 'stamp' ? `숫자 ${memo.text}` : memo.kind === 'arrow' ? '화살표' : '')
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
      <p>{one ? one.title || SPEC[one.type].name : memo ? mark || memo.text || NOTE[memo.kind].name : `${what} ${count}개 선택`}</p>
      {one && item(PanelTopOpen, '열기', '더블클릭', () => openWindow(one.id))}
      {one && item(Pencil, '이름 변경', 'F2', () => useStore.setState({ naming: one.id }))}
      {one && item(StickyNote, '이 위젯에 메모 붙이기', '', () => acts.memo(one.id))}
      {memo && memo.kind !== 'arrow' && item(Pencil, '내용 고치기', 'F2', () => openNote(memo.id))}
      {memo && !area && memo.kind !== 'arrow' && (memo.anchorId ? item(Link2Off, '위젯에서 떼기', '', () => attach(memo.id, null)) : item(Link2, '위젯에 붙이기', '', () => useStore.setState({ aiming: memo.id })))}
      {memo && canFold(memo.kind) && item(memo.collapsed ? ChevronsUpDown : ChevronsDownUp, memo.collapsed ? '펼치기' : area ? '접기' : '아이콘으로 접기', '', () => foldNote(memo.id, !memo.collapsed))}
      {free.length > 0 && item(Group, `안의 항목 ${free.length}개 묶기`, '', () => { gather(area!.id, free); toast('이제 영역 이름을 끌면 안의 것도 함께 움직여요.') })}
      {area && !area.collapsed && held.length > 0 && item(Scan, '내용에 맞게 크기 조절', '', () => acts.fit(area.id))}
      {canGroup && item(BoxSelect, '영역으로 묶기', '', () => acts.group(at.ids))}
      {home.length > 0 && item(LogOut, '영역에서 빼기', '', () => ungroup(home))}
      {item(Copy, area && !area.collapsed ? '영역만 복제' : `복제${many}`, 'Ctrl+D', () => duplicate(at.ids, area?.collapsed))}
      {area && !area.collapsed && held.length > 0 && item(CopyPlus, '내용까지 복제', '', () => duplicate(at.ids, true))}
      {mine.length > 0 && item(Unlink, '연결 끊기', '', () => removeItems([], links), { off: !links.length })}
      <hr />
      {item(Trash2, area && held.length ? '영역만 제거' : `제거${many}`, 'Delete', () => { removeItems(at.ids, []); toast(`${what}${what === '메모' || memos.length ? '를' : '을'} 제거했어요. 위쪽 되돌리기로 살릴 수 있어요.`) }, { del: true })}
      {area && held.length > 0 && (sure
        ? <button role="menuitem" className="del sure" autoFocus onClick={() => { close(); removeItems([area.id, ...held], []); toast('영역과 안의 것을 모두 제거했어요. 위쪽 되돌리기로 살릴 수 있어요.') }}><Trash2 size={16} /><span>{[beads.length && `위젯 ${beads.length}개`, held.length - beads.length && `메모와 표시 ${held.length - beads.length}개`, cut && `밖으로 이어진 선 ${cut}개`].filter(Boolean).join(', ')}도 사라져요. <b>모두 제거</b></span></button>
        : <button role="menuitem" className="del" onClick={() => setSure(true)}><Trash2 size={16} />내용까지 제거<kbd /></button>)}
    </div>
  )
}
