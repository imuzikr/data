import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Handle, NodeResizer, NodeToolbar, Position, useReactFlow, type Node, type NodeProps } from '@xyflow/react'
import { AArrowDown, AArrowUp, Bold, BoxSelect, ChevronDown, CircleHelp, Copy, Lightbulb, Link2, Link2Off, List as Bullets, ListChecks, ListOrdered, ListTodo, Minimize2, Minus, Pencil, Plus, StickyNote, Trash2, Type } from 'lucide-react'
import { LISTS, MARK_COLORS, MAX_TEXT, NOTE, NOTE_COLORS, PICKS, SIZES, STAMP_MAX, STAMP_MIN, isMark, lines, stampStep, progress, recheck, type List, type Note, type NoteColor, type NoteKind, type Pick, type Size } from '../core/notes'
import { arrowPath, ends, FOLD, folding, inside, spanned, type Point } from '../core/noteLayout'
import { Nubs, useAlone } from './Ties'
import { attach, duplicate, editNote, foldNote, openNote, removeItems, toast, useStore } from '../store'

export type NoteNode = Node<Note & Record<string, unknown>, 'note'>
const PICK_ICON: Record<Pick, typeof Type> = { title: Type, memo: StickyNote, task: ListTodo, question: CircleHelp, area: BoxSelect }
const LIST_ICON = { bullet: Bullets, number: ListOrdered, check: ListChecks }
const EMPTY: Record<NoteKind, string> = { title: '제목을 쓰세요', memo: '설명을 쓰세요', question: '질문을 쓰세요', area: '영역 이름', stamp: '', arrow: '' }
const STEP = Object.keys(SIZES) as Size[]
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
  return <div className="grow nodrag nopan nowheel" data-part={name}><span aria-hidden="true">{v + '\u200b'}</span><textarea ref={box} aria-label={name} value={v} placeholder={hint} rows={1} spellCheck={false} maxLength={MAX_TEXT}
    onChange={e => { const t = e.target.value; setV(t); set(t); if (t.length >= MAX_TEXT) toast(`한 칸에 ${MAX_TEXT.toLocaleString()}자까지 쓸 수 있어요. 이어지는 글은 메모를 하나 더 놓아 적어 주세요.`) }} /></div>
}

/** 줄마다 기호, 번호, 체크 칸을 붙여 보여 준다. 빈 줄은 간격으로만 쓴다. */
function Lines({ id, data }: { id: string; data: Note }) {
  let no = 0
  const on = data.checked ?? [], p = progress(data)
  const flip = (i: number) => editNote(id, { checked: on.includes(i) ? on.filter(k => k !== i) : [...on, i].sort((a, b) => a - b) })
  return (
    <div className="lines" data-part="설명 내용">
      {lines(data.text).map((t, i) => !t.trim() ? <div key={i} className="gap" /> : (
        <div key={i} className={data.list === 'check' && on.includes(i) ? 'line done' : 'line'}>
          {data.list === 'check' ? <input type="checkbox" className="nodrag nopan" aria-label={t} checked={on.includes(i)} onChange={() => flip(i)} /> : <span className="mk" aria-hidden="true">{data.list === 'number' ? `${++no}.` : '•'}</span>}
          <span className="txt">{t}</span>
        </div>
      ))}
      {data.list === 'check' && p.all > 0 && <small className="txt tally">{p.all}개 중 {p.done}개 완료</small>}
    </div>
  )
}

/** 고른 메모 위에 뜨는 도구. 위 줄은 색과 지우기, 아래 줄은 크기와 붙이기다. 설명과 질문의 아래 줄은 메모지 안에 늘 있다. */
function Bar({ id, data, show, children }: { id: string; data: Note; show: boolean; children?: ReactNode }) {
  const mark = isMark(data.kind), names = mark ? MARK_COLORS : NOTE_COLORS
  return (
    <NodeToolbar isVisible={show} position={Position.Top} offset={10} className={`note-bar nodrag nopan ${mark ? 'marks' : ''}`}>
      <div>
        {(Object.keys(names) as NoteColor[]).map(c => <button key={c} className={`dot c-${c}`} aria-label={`${names[c]}색`} title={names[c]} aria-pressed={c === data.color} onClick={() => { if (c !== data.color) editNote(id, { color: c }) }}><i /></button>)}
        <hr />
        {data.kind === 'arrow' && children}
        {data.kind !== 'arrow' && <button aria-label="내용 고치기" title="내용 고치기 (두 번 누르기)" onClick={() => openNote(id)}><Pencil size={16} /></button>}
        <button aria-label="복제" title="복제 (Ctrl+D)" onClick={() => duplicate([id], data.collapsed)}><Copy size={16} /></button>
        <button aria-label="제거" title="제거 (Delete)" onClick={() => { removeItems([id], []); toast('제거했어요. 위쪽 되돌리기로 살릴 수 있어요.') }}><Trash2 size={16} /></button>
      </div>
      {children && data.kind !== 'arrow' && <div>{children}</div>}
    </NodeToolbar>
  )
}
function Sizer({ data, set, less, more }: { data: Note; set: (s: Size) => void; less: string; more: string }) {
  const at = STEP.indexOf(data.size ?? 'md'), [A, B] = data.kind === 'arrow' ? [Minus, Plus] : [AArrowDown, AArrowUp]
  return <><button aria-label={less} title={less} disabled={at === 0} onClick={() => set(STEP[at - 1])}><A size={18} /></button><button aria-label={more} title={more} disabled={at === 2} onClick={() => set(STEP[at + 1])}><B size={18} /></button></>
}
/** 메모지 위쪽에 늘 보이는 서식 줄. 쓰는 중에 눌러도 커서가 글에 남는다. */
function Strip({ id, data }: { id: string; data: Note }) {
  const list = data.list ?? 'plain'
  return (
    <div className="strip" role="group" aria-label="메모 서식" onMouseDown={e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault() }}>
      {data.kind === 'memo' && <button aria-label="굵게" title="굵게" aria-pressed={!!data.bold} onClick={() => editNote(id, { bold: !data.bold || undefined })}><Bold size={16} /></button>}
      <Sizer data={data} set={s => editNote(id, { size: s })} less="글자 작게" more="글자 크게" />
      {data.kind === 'memo' && (Object.keys(LISTS) as Exclude<List, 'plain'>[]).map(l => { const Icon = LIST_ICON[l]; return <button key={l} aria-label={LISTS[l]} title={`${LISTS[l]}: 한 줄이 한 항목이에요`} aria-pressed={list === l} onClick={() => editNote(id, { list: list === l ? undefined : l })}><Icon size={17} /></button> })}
      {data.anchorId ? <button aria-label="위젯에서 떼기" title="위젯에서 떼기" onClick={() => attach(id, null)}><Link2Off size={16} /></button>
        : <button aria-label="위젯에 붙이기" title="위젯에 붙이기: 위젯을 옮길 때 따라가요" onClick={() => useStore.setState({ aiming: id, naming: null })}><Link2 size={16} /></button>}
      <button className="min" aria-label="아이콘으로 접기" title="작은 아이콘으로 접기" onClick={() => foldNote(id, true)}><Minimize2 size={15} /></button>
    </div>
  )
}
function Joiner({ id, data }: { id: string; data: Note }) {
  return data.anchorId
    ? <button className="wide" aria-label="위젯에서 떼기" title="위젯에서 떼기" onClick={() => attach(id, null)}><Link2Off size={17} />떼기</button>
    : <button className="wide" aria-label="위젯에 붙이기" title="위젯에 붙이면 위젯을 옮길 때 따라가요" onClick={() => useStore.setState({ aiming: id })}><Link2 size={17} />붙이기</button>
}

const NoteView = memo(({ id, data, selected, dragging }: NodeProps<NoteNode>) => {
  const edit = useStore(s => s.naming === id)
  const [sizing, setSizing] = useState(false)
  const part = useRef('')
  const visit = useRef(0)
  if (!edit) visit.current = Date.now()
  const { kind, color } = data
  const spec = NOTE[kind]
  const write = (patch: Partial<Note>) => editNote(id, patch, `note:${id}:${visit.current}:${Object.keys(patch)[0]}`)
  const [hint, setHint] = useState(false)
  const size = data.size ?? 'md', list = data.list ?? 'plain', alone = useAlone()
  const end = () => {
    if (useStore.getState().naming === id) useStore.setState({ naming: null })
    // 글자가 없는 제목은 보이지 않으므로 남기지 않는다.
    const now = useStore.getState().notes.find(n => n.id === id)
    if (now?.kind === 'title' && !now.text.trim()) removeItems([id], [])
  }
  const paper = kind === 'memo' || kind === 'question'
  if (paper && data.collapsed) {
    const Icon = kind === 'question' ? CircleHelp : list === 'check' ? ListTodo : Written, first = lines(data.text).find(t => t.trim()) ?? spec.name
    return <div className={`cnote tiny c-${color} ${selected ? 'sel' : ''}`} role="button" aria-label={`메모 펼치기: ${first}`} title={first} onClick={e => { if (!e.ctrlKey && !e.shiftKey && !e.metaKey && !useStore.getState().aiming) foldNote(id, false) }}><Icon size={27} /><Nubs id={id} /></div>
  }
  return (
    <div className={`cnote k-${kind} c-${color} s-${size} ${data.bold ? 'bold' : ''} ${data.collapsed ? 'shut' : ''} ${selected ? 'sel' : ''} ${edit ? 'edit' : ''}`} style={{ minHeight: sizing ? '100%' : data.collapsed ? FOLD.h : data.h }}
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
      {selected && alone && !edit && !data.collapsed && <NodeResizer minWidth={spec.min[0]} minHeight={spec.min[1]} maxWidth={5000} maxHeight={5000} lineClassName="size-line" handleClassName="size-dot" onResizeStart={() => setSizing(true)}
        onResizeEnd={(_, r) => { setSizing(false); const p = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; if (p.x !== data.x || p.y !== data.y || p.w !== data.w || p.h !== data.h) editNote(id, p) }} />}
      <Bar id={id} data={data} show={selected && alone && !edit && !dragging && !sizing}>
        {kind === 'title' && <><Sizer data={data} set={s => editNote(id, { size: s })} less="글자 작게" more="글자 크게" /><Joiner id={id} data={data} /></>}
      </Bar>
      {kind !== 'area' && <Nubs id={id} />}
      {kind === 'area' ? <>
        {(['top', 'right', 'bottom', 'left'] as const).map(s => <b key={s} className={`rim at-${s}`} />)}
        {data.collapsed && <Folded area={data} />}
        <div className="tab">{!edit && <button className="fold nodrag nopan" aria-label={data.collapsed ? '영역 펼치기' : '영역 접기'} title={data.collapsed ? '펼치기' : '접기'} aria-expanded={!data.collapsed} onClick={() => foldNote(id, !data.collapsed)}><ChevronDown size={17} /></button>}<Text name="영역 이름" value={data.text} hint={EMPTY.area} edit={edit} focus set={text => write({ text: text.replace(/\n/g, ' ') })} /></div>
      </> : <>
        {paper && <Strip id={id} data={data} />}
        {kind === 'question' && <em aria-hidden="true">?</em>}
        {list !== 'plain' && data.text && !edit ? <Lines id={id} data={data} />
          : <Text name={`${spec.name} 내용`} value={data.text} hint={list === 'check' ? '할 일을 한 줄에 하나씩 쓰세요' : EMPTY[kind]} edit={edit} focus={part.current !== '답' && part.current !== '힌트'}
            set={text => write({ text: kind === 'title' ? text.replace(/\n/g, ' ') : text, ...(data.checked?.length ? { checked: recheck(data.text, text, data.checked) } : {}) })} />}
        {kind === 'question' && <div className="reply" data-part="답" onClick={e => { if (!edit && !e.ctrlKey && !e.shiftKey && !e.metaKey && e.detail === 1) { part.current = '답'; useStore.setState({ naming: id }) } }}><Text name="답" value={data.answer ?? ''} hint={ANSWER} edit={edit} focus={part.current === '답'} set={answer => write({ answer })} /></div>}
        {/* 힌트 칸이 답 칸을 밀어내면 누른 곳이 달라지므로 답 아래에 둔다. */}
        {kind === 'question' && (edit || data.hint) && <div className="clue" data-part={edit || hint ? '힌트' : undefined}>
          {edit ? <><Lightbulb size={16} /><Text name="힌트" value={data.hint ?? ''} hint="힌트 (비워 두면 보이지 않아요)" edit focus={part.current === '힌트'} set={h => write({ hint: h || undefined })} /></>
            : <><button className="nodrag nopan" aria-expanded={hint} onClick={() => setHint(!hint)}><Lightbulb size={16} />{hint ? '힌트 숨기기' : '힌트 보기'}</button>{hint && <div className="txt">{data.hint}</div>}</>}
        </div>}
      </>}
    </div>
  )
})
export default NoteView

/** 글이 적힌 메모지. 접은 설명 메모의 그림이다. */
const Written = ({ size }: { size: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 14.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9.5z" /><path d="M14.5 21v-4.5a2 2 0 0 1 2-2H21" /><path d="M7 7.6h10M7 11.4h10M7 15.2h3.800" strokeWidth={1.7} /></svg>

/** 접은 영역에 무엇이 들었는지 알려 준다. 밖으로 이어진 선은 양옆의 점에 모인다. */
function Folded({ area }: { area: Note }) {
  const { nodes, edges, notes } = useStore()
  const has = new Set(inside(area, notes)), beads = nodes.filter(n => has.has(n.id)).length, memos = notes.filter(n => has.has(n.id) && !isMark(n.kind)).length, c = folding(notes, edges).count.get(area.id)
  const join = (...l: unknown[]) => l.filter(Boolean).join(', ')
  return <><small className="txt holds">{join(beads && `위젯 ${beads}개`, memos && `메모 ${memos}개`) || '비어 있어요'}{'\n'}{join(c?.in && `들어오는 선 ${c.in}개`, c?.out && `나가는 선 ${c.out}개`)}</small><Handle type="target" position={Position.Left} isConnectable={false} className={c?.in ? 'port' : 'port off'} /><Handle type="source" position={Position.Right} isConnectable={false} className={c?.out ? 'port' : 'port off'} /></>
}

/** 숫자 스탬프와 화살표. 화살표는 몸통만 눌리고, 고르면 양 끝을 끌어 방향과 길이를 바꾼다. */
export const MarkView = memo(({ id, data, selected, dragging }: NodeProps<NoteNode>) => {
  const edit = useStore(s => s.naming === id)
  const flow = useReactFlow()
  const [pull, setPull] = useState<{ tail: Point; head: Point } | null>(null)
  const size = data.size ?? 'md', alone = useAlone() && selected
  const done = useRef(false)
  const [sizing, setSizing] = useState(false)
  if (data.kind === 'stamp') {
    const step = (by: 1 | -1) => { const w = stampStep(data.w, by), d = w && (w - data.w) / 2; if (w) editNote(id, { x: data.x - d!, y: data.y - d!, w, h: w }) }
    const end = (v: string, save: boolean) => {
      if (done.current) return
      done.current = true
      useStore.setState({ naming: null })
      if (save && v.trim() && v.trim() !== data.text) editNote(id, { text: v.trim() })
    }
    return (
      <div className={`stamp c-${data.color} ${data.text.length > 2 ? 'long' : ''} ${selected ? 'sel' : ''}`} role="img" aria-label={`숫자 ${data.text}`}>
        <Bar id={id} data={data} show={alone && !edit && !dragging && !sizing}><button aria-label="작게" title="작게" disabled={!stampStep(data.w, -1)} onClick={() => step(-1)}><Minus size={18} /></button><button aria-label="크게" title="크게 (모서리를 끌어도 돼요)" disabled={!stampStep(data.w, 1)} onClick={() => step(1)}><Plus size={18} /></button><Joiner id={id} data={data} /></Bar>
        {alone && !edit && <NodeResizer keepAspectRatio minWidth={STAMP_MIN} minHeight={STAMP_MIN} maxWidth={STAMP_MAX} maxHeight={STAMP_MAX} lineClassName="size-line" handleClassName="size-dot" onResizeStart={() => setSizing(true)}
          onResizeEnd={(_, r) => { setSizing(false); const w = Math.round(r.width); if (w !== data.w) editNote(id, { x: Math.round(r.x), y: Math.round(r.y), w, h: w }) }} />}
        {edit ? <input className="nodrag nopan" aria-label="숫자 고치기" autoFocus defaultValue={data.text} maxLength={3} onFocus={e => { done.current = false; e.target.select() }} onBlur={e => end(e.target.value, true)}
          onKeyDown={e => { e.stopPropagation(); if (!e.nativeEvent.isComposing && (e.key === 'Enter' || e.key === 'Escape')) end(e.currentTarget.value, e.key === 'Enter') }} />
          : <span>{data.text}</span>}
      </div>
    )
  }
  const { tail, head } = pull ?? ends(data), d = arrowPath({ x: tail.x - data.x, y: tail.y - data.y }, { x: head.x - data.x, y: head.y - data.y }, size)
  const grip = (end: 'tail' | 'head') => {
    const p = end === 'tail' ? tail : head
    return <g className={`tip-${end} nodrag nopan`} transform={`translate(${p.x - data.x} ${p.y - data.y})`}
      onPointerDown={e => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); setPull({ tail, head }) }}
      onPointerMove={e => { if (pull) setPull({ ...pull, [end]: flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }) }) }}
      onPointerUp={() => { if (!pull) return; const s = spanned(pull.tail, pull.head); setPull(null); if (Math.hypot(pull.tail.x - pull.head.x, pull.tail.y - pull.head.y) > 12 && (['x', 'y', 'w', 'h', 'head'] as const).some(k => s[k] !== data[k])) editNote(id, s) }}
      onPointerCancel={() => setPull(null)}><circle r={20} className="room" /><circle r={7} /></g>
  }
  return (
    <div className={`arrow c-${data.color} ${selected ? 'sel' : ''}`} style={{ width: data.w, height: data.h }} role="img" aria-label="화살표">
      <Bar id={id} data={data} show={alone && !dragging && !pull}><Sizer data={data} set={s => editNote(id, { size: s })} less="가늘게" more="굵게" /></Bar>
      <svg width={data.w} height={data.h}><path className="hit" d={`M${tail.x - data.x} ${tail.y - data.y}L${head.x - data.x} ${head.y - data.y}`} /><path className="shape" d={d} />{alone && !dragging && <>{grip('tail')}{grip('head')}</>}</svg>
    </div>
  )
})

/** 메모를 고르는 단추. 캔버스 아래 도구와 오른쪽 클릭 메뉴에서 함께 쓴다. */
export const NotePicks = ({ pick }: { pick: (k: Pick) => void }) => (
  <>{(Object.keys(PICKS) as Pick[]).map(k => { const Icon = PICK_ICON[k]; return <button key={k} className={`pick c-${PICKS[k].color}`} aria-label={`메모: ${PICKS[k].name}`} onClick={() => pick(k)}><Icon size={17} /><b>{PICKS[k].name}</b><small>{PICKS[k].hint}</small></button> })}</>
)
/** 고른 종류로 새 메모를 만들 때 미리 정해 두는 것 */
export const preset = (k: Pick): Partial<Note> => (k === 'task' ? { list: 'check', color: PICKS.task.color } : {})
