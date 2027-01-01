import { memo, useEffect, useRef, useState } from 'react'
import { NodeResizer, NodeToolbar, Position, type Node, type NodeProps } from '@xyflow/react'
import { Copy, Pencil, Trash2, Type, StickyNote, CircleHelp, BoxSelect } from 'lucide-react'
import { NOTE, NOTE_COLORS, NOTE_KINDS, type Note, type NoteColor, type NoteKind } from '../core/notes'
import { duplicate, editNote, removeItems, toast, useStore } from '../store'

export type NoteNode = Node<Note & Record<string, unknown>, 'note'>
export const NOTE_ICON: Record<NoteKind, typeof Type> = { title: Type, memo: StickyNote, question: CircleHelp, area: BoxSelect }
const EMPTY: Record<NoteKind, string> = { title: '제목을 쓰세요', memo: '설명을 쓰세요', question: '질문을 쓰세요', area: '영역 이름' }
const ANSWER = '답을 쓰는 곳'

/** 글의 양에 맞춰 늘어나는 글상자. 고치는 중에도 읽을 때와 자리가 같다. */
function Text({ name, value, hint, edit, focus, set }: { name: string; value: string; hint: string; edit: boolean; focus?: boolean; set: (v: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null)
  // 저장소를 거쳐 돌아온 글을 그대로 쓰면 한글을 잇달아 칠 때 글자가 빠진다.
  const [v, setV] = useState(value)
  useEffect(() => { if (!edit) setV(value) }, [edit, value])
  useEffect(() => {
    if (!edit || !focus) return
    // 갓 놓은 메모는 크기를 잴 때까지 숨어 있어서, 보일 때까지 기다렸다가 커서를 넣는다.
    let id = 0
    const go = () => { const b = box.current; if (!b) return; b.focus({ preventScroll: true }); if (document.activeElement === b) b.setSelectionRange(b.value.length, b.value.length); else id = requestAnimationFrame(go) }
    go()
    return () => cancelAnimationFrame(id)
  }, [edit])
  if (!edit) return <div className={value ? 'txt' : 'txt ph'} data-part={name}>{value || hint}</div>
  return <div className="grow nodrag nopan nowheel" data-part={name}><span aria-hidden="true">{v + '\u200b'}</span><textarea ref={box} aria-label={name} value={v} placeholder={hint} rows={1} spellCheck={false} onChange={e => { setV(e.target.value); set(e.target.value) }} /></div>
}

const NoteView = memo(({ id, data, selected, dragging }: NodeProps<NoteNode>) => {
  const edit = useStore(s => s.naming === id)
  const [sizing, setSizing] = useState(false)
  const part = useRef('')
  const visit = useRef(0)
  if (!edit) visit.current = Date.now()
  const { kind, color } = data
  const spec = NOTE[kind]
  const write = (patch: Partial<Note>) => editNote(id, patch, `note:${id}:${visit.current}`)
  const end = () => {
    if (useStore.getState().naming === id) useStore.setState({ naming: null })
    // 글자가 없는 제목은 보이지 않으므로 남기지 않는다.
    const now = useStore.getState().notes.find(n => n.id === id)
    if (now?.kind === 'title' && !now.text.trim()) removeItems([id], [])
  }
  return (
    <div className={`cnote k-${kind} c-${color} ${selected ? 'sel' : ''} ${edit ? 'edit' : ''}`} style={{ minHeight: sizing ? '100%' : data.h }}
      onPointerDownCapture={e => { part.current = (e.target as HTMLElement).closest('[data-part]')?.getAttribute('data-part') ?? '' }}
      onBlur={e => { if (edit && !e.currentTarget.contains(e.relatedTarget as HTMLElement | null)) end() }}
      onKeyDown={e => {
        if (!edit) return
        e.stopPropagation()
        // 제목과 영역 이름은 한 줄이므로 Enter로 마친다.
        if (e.nativeEvent.isComposing || !(e.key === 'Escape' || (e.key === 'Enter' && (kind === 'title' || kind === 'area' || e.ctrlKey || e.metaKey)))) return
        e.preventDefault()
        const host = e.currentTarget.closest<HTMLElement>('.react-flow__node')
        ;(e.target as HTMLElement).blur()
        host?.focus({ preventScroll: true })
      }}>
      {selected && !edit && <NodeResizer minWidth={spec.min[0]} minHeight={spec.min[1]} lineClassName="size-line" handleClassName="size-dot" onResizeStart={() => setSizing(true)}
        onResizeEnd={(_, r) => { setSizing(false); const p = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; if (p.x !== data.x || p.y !== data.y || p.w !== data.w || p.h !== data.h) editNote(id, p) }} />}
      <NodeToolbar isVisible={selected && !edit && !dragging && !sizing} position={Position.Top} offset={10} className="note-bar nodrag nopan">
        {(Object.keys(NOTE_COLORS) as NoteColor[]).map(c => <button key={c} className={`dot c-${c}`} aria-label={`${NOTE_COLORS[c]}색`} title={NOTE_COLORS[c]} aria-pressed={c === color} onClick={() => { if (c !== color) editNote(id, { color: c }) }}><i /></button>)}
        <hr />
        <button aria-label="내용 고치기" title="내용 고치기 (두 번 누르기)" onClick={() => useStore.setState({ naming: id })}><Pencil size={16} /></button>
        <button aria-label="복제" title="복제 (Ctrl+D)" onClick={() => duplicate([id])}><Copy size={16} /></button>
        <button aria-label="제거" title="제거 (Delete)" onClick={() => { removeItems([id], []); toast('메모를 제거했어요. 위쪽 되돌리기로 살릴 수 있어요.') }}><Trash2 size={16} /></button>
      </NodeToolbar>
      {kind === 'area' ? <>
        {(['top', 'right', 'bottom', 'left'] as const).map(s => <b key={s} className={`rim at-${s}`} />)}
        <div className="tab"><Text name="영역 이름" value={data.text} hint={EMPTY.area} edit={edit} focus set={text => write({ text: text.replace(/\n/g, ' ') })} /></div>
      </> : <>
        {kind === 'question' && <em aria-hidden="true">?</em>}
        <Text name={`${spec.name} 내용`} value={data.text} hint={EMPTY[kind]} edit={edit} focus={part.current !== '답'} set={text => write({ text: kind === 'title' ? text.replace(/\n/g, ' ') : text })} />
        {kind === 'question' && <div className="reply" data-part="답"><Text name="답" value={data.answer ?? ''} hint={ANSWER} edit={edit} focus={part.current === '답'} set={answer => write({ answer })} /></div>}
      </>}
    </div>
  )
})
export default NoteView

/** 메모 네 가지를 고르는 단추. 캔버스 아래 도구와 오른쪽 클릭 메뉴에서 함께 쓴다. */
export const NotePicks = ({ pick }: { pick: (k: NoteKind) => void }) => (
  <>{NOTE_KINDS.map(k => { const Icon = NOTE_ICON[k]; return <button key={k} className={`pick c-${NOTE[k].color}`} aria-label={`메모: ${NOTE[k].name}`} onClick={() => pick(k)}><Icon size={17} /><b>{NOTE[k].name}</b><small>{NOTE[k].hint}</small></button> })}</>
)
