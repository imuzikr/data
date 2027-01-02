import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, SelectionMode, getBezierPath, useConnection, useReactFlow,
  type ConnectionLineComponentProps, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, Hand, Maximize, Minus, MousePointer2, MoveUpRight, Plus, Settings2, StickyNote, Trash2 } from 'lucide-react'
import { SPEC, emptyHint, pairings } from '../engine/widgets'
import { align, type Align } from '../core/align'
import { isMark, MARK_COLORS, NOTE, PICKS, stampStep, tucks, type NoteColor, type Pick } from '../core/notes'
import { areaOf, arrowPath, carried, folding, holds, inside, shown, spanned, type Point, type Rect } from '../core/noteLayout'
import { addMark, addNote, addWidget, attach, canConnect, connect, duplicate, editNote, foldNote, fresh, moveNodes, openNote, openWindow, removeItems, rename, rewire, tieId, toast, useStore } from '../store'
import { COLOR, Tile } from './icons'
import { Ties, canTie, type Tied, Many } from './Ties'
import { NodeMenu, type NodeActs, type NodeMenuAt } from './NodeMenu'
import NoteView, { MarkView, NotePicks, preset, type NoteNode } from './Notes'

type BeadNode = Node<{ type: string; title?: string }, 'bead'>
type AnyNode = BeadNode | NoteNode

function NameInput({ id, value }: { id: string; value: string }) {
  const [v, set] = useState(value)
  const done = useRef(false)
  const end = (save: boolean) => {
    if (done.current) return
    done.current = true
    if (save) rename(id, v)
    useStore.setState({ naming: null })
  }
  return <input className="naming nodrag nopan" aria-label="위젯 새 이름" autoFocus value={v} spellCheck={false} onFocus={e => e.target.select()} onChange={e => set(e.target.value)} onBlur={() => end(true)}
    onDoubleClick={e => e.stopPropagation()} onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return
      const node = e.currentTarget.closest<HTMLElement>('.react-flow__node')
      end(e.key === 'Enter')
      node?.focus()
    }} />
}

/** 괄호 안의 영어 이름이 두 줄로 갈라지지 않게 한다. */
const whole = (name: string) => name.replace(/\([^)]*\)/g, m => m.replaceAll(' ', '\u00a0'))
const Bead = memo(({ id, data, selected, dragging }: NodeProps<BeadNode>) => {
  const spec = SPEC[data.type]
  const r = useStore(s => s.results[id])
  // 선을 끄는 동안 이을 수 있는 위젯은 밝히고 나머지는 흐리게 한다.
  const hint = useConnection(c => {
    if (!c.inProgress || c.fromNode.id === id) return ''
    const ok = c.fromHandle.type === 'source' ? canConnect(c.fromNode.id, id) : canConnect(id, c.fromNode.id)
    return ok ? 'ok' : 'dim'
  })
  const tied = useStore(s => s.tying?.over === id)
  const status = r?.status ?? 'waiting'
  const naming = useStore(s => s.naming === id)
  return (
    <div className={`bead ${status} ${selected ? 'sel' : ''} ${tied ? 'ok tied' : hint}`} style={{ '--c': COLOR[spec.cat] } as React.CSSProperties}>
      <div className={`ball ds-node ${selected ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''}`}>
        {spec.inputs.length > 0 && <Handle type="target" position={Position.Left} aria-label={`${spec.name} 입력`} />}
        <Tile type={data.type} ready={status === 'done' || status === 'running'} />
        {spec.outputs.length > 0 && <Handle type="source" position={Position.Right} aria-label={`${spec.name} 출력`} />}
        {status === 'error' && <em aria-label="오류">!</em>}
        {status === 'ready' && <em className="set" aria-label="학습기 준비" title="데이터 없이 학습기 설정만 보내고 있어요"><Settings2 size={13} /></em>}
        {status === 'held' && <em className="look" aria-label="확인 필요">!</em>}
      </div>
      {naming ? <NameInput id={id} value={data.title || spec.name} /> : <strong>{whole(data.title || spec.name)}</strong>}
      <small title={r?.summary}>{r?.summary}</small>
    </div>
  )
})

const Thread = memo((p: EdgeProps<Edge<{ from: string; to: string; out: string; in: string }>>) => {
  const d = p.data!
  const open = useStore(s => s.edgeOpen === p.id)
  const from = useStore(s => s.results[p.source]?.status ?? 'waiting')
  const amount = useStore(s => s.results[p.source]?.flow?.[d.out])
  const full = amount !== undefined && from !== 'error'
  const running = useStore(s => s.results[p.target]?.status === 'running')
  const [path, x, y] = getBezierPath({ ...p, curvature: 0.35 })
  const a = SPEC[d.from], b = SPEC[d.to]
  const all = pairings(d.from, d.to)
  const out = a.outputs.find(o => o.id === d.out)!, inp = b.inputs.find(i => i.id === d.in)!
  const label = out.type === 'data' && ['test', 'extra'].includes(inp.id) ? inp.label : out.label
  const note = full ? amount : from === 'done' || from === 'ready' ? emptyHint(d.from, d.out) : from === 'error' || from === 'held' ? '앞 위젯을 확인해 주세요' : from === 'running' ? '계산 중' : '앞 위젯을 기다려요'
  // 이름은 선을 따라 쓴다. 왼쪽으로 가는 선에서는 거꾸로 뒤집히지 않게 반대 방향의 길을 쓴다.
  const rail = p.targetX >= p.sourceX ? path : getBezierPath({ sourceX: p.targetX, sourceY: p.targetY, sourcePosition: p.targetPosition, targetX: p.sourceX, targetY: p.sourceY, targetPosition: p.sourcePosition, curvature: 0.35 })[0]
  const toggle = () => useStore.setState({ edgeOpen: open ? null : p.id })
  const [over, setOver] = useState(false)
  const stroke = { stroke: `url(#g${p.id})` }
  const [flip, setFlip] = useState(false)
  const pop = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open && pop.current) setFlip(pop.current.getBoundingClientRect().bottom > innerHeight - 8) }, [open])
  return (
    <>
      <defs>
        <linearGradient id={`g${p.id}`} gradientUnits="userSpaceOnUse" x1={p.sourceX} y1={p.sourceY} x2={p.targetX} y2={p.targetY}>
          <stop offset="0.1" stopColor={COLOR[a.cat]} /><stop offset="0.9" stopColor={COLOR[b.cat]} />
        </linearGradient>
      </defs>
      <g className={`thread ${full ? 'on' : ''} ${running ? 'run' : ''} ${p.selected || open ? 'sel' : ''}`} onPointerEnter={e => setOver(e.pointerType === 'mouse')} onPointerLeave={() => setOver(false)}>
        <BaseEdge path={path} interactionWidth={26} className="pipe" style={stroke} />
        <path d={path} className="stream" />
        <path id={`r${p.id}`} d={rail} className="rail" />
        <text className="name" dy="-8" role="button" tabIndex={0} aria-expanded={open} aria-label={`${label}, ${note}`}
          onClick={e => { e.stopPropagation(); toggle() }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle() } }}>
          <textPath href={`#r${p.id}`} startOffset="50%" textAnchor="middle">{label}</textPath>
        </text>
      </g>
      <EdgeLabelRenderer>
        {over && !open && <div className="flowtip" style={{ transform: `translate(-50%, 14px) translate(${x}px, ${y}px)` }}>{label} <b>{note}</b></div>}
        <div className={`edge ${open ? 'open' : ''} nodrag nopan`} style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>
          {open && (
            <div className={flip ? 'pop flip' : 'pop'} ref={pop}>
              <p><b>{label}</b> {note}</p>
              {all.length > 1 && all.map(q => (
                <button key={q.out.id + q.in.id} aria-pressed={q.out.id === d.out && q.in.id === d.in} onClick={() => rewire(p.id, q.out.id, q.in.id)}>
                  {q.out.label}{b.inputs.filter(i => i.type === q.in.type).length > 1 && <small> → {q.in.label}</small>}
                </button>
              ))}
              <button className="del" onClick={() => removeItems([], [p.id])}><Trash2 size={15} />연결 끊기</button>
            </div>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  )
})

function Loose({ fromX, fromY, toX, toY, fromPosition, toPosition, fromNode, connectionStatus }: ConnectionLineComponentProps) {
  const [path] = getBezierPath({ sourceX: fromX, sourceY: fromY, targetX: toX, targetY: toY, sourcePosition: fromPosition, targetPosition: toPosition, curvature: 0.35 })
  const c = COLOR[SPEC[(fromNode.data as { type: string }).type].cat]
  return <g><path d={path} fill="none" stroke={c} strokeWidth={4} strokeLinecap="round" strokeDasharray={connectionStatus === 'valid' ? undefined : '2 9'} /><circle cx={toX} cy={toY} r={7} fill={c} /></g>
}

/** 접은 영역의 바깥으로 이어지는 선. 보기만 하고, 고치려면 영역을 편다. */
const Through = memo((p: EdgeProps<Edge<{ from: string; to: string }>>) => {
  const [path] = getBezierPath({ ...p, curvature: 0.35 })
  const a = COLOR[SPEC[p.data!.from].cat], b = COLOR[SPEC[p.data!.to].cat]
  return <><defs><linearGradient id={`g${p.id}`} gradientUnits="userSpaceOnUse" x1={p.sourceX} y1={p.sourceY} x2={p.targetX} y2={p.targetY}><stop offset="0.1" stopColor={a} /><stop offset="0.9" stopColor={b} /></linearGradient></defs>
    <g className="thread on through"><path d={path} className="pipe" fill="none" style={{ stroke: `url(#g${p.id})` }} /></g></>
})

const rectOf = (n: AnyNode): Rect => ({ x: n.position.x, y: n.position.y, w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? n.initialHeight ?? 0 })
const tiesOf = (nodes: AnyNode[]): Tied[] => {
  const by = new Map(nodes.map(n => [n.id, n]))
  return nodes.flatMap(n => {
    if (n.type === 'bead' || n.hidden || !canTie(n.data.kind)) return []
    const to = by.get(n.data.anchorId as string)
    return [{ id: n.id, kind: n.data.kind, box: rectOf(n), to: to && !to.hidden ? { id: to.id, box: rectOf(to) } : undefined }]
  })
}

/** 위젯에서 이름표를 뺀 그림의 높이 */
const BALL = 64
const LINES: [Align, typeof Plus, string][][] = [
  [['left', AlignStartVertical, '왼쪽 맞춤'], ['center', AlignCenterVertical, '좌우 가운데 맞춤'], ['right', AlignEndVertical, '오른쪽 맞춤']],
  [['top', AlignStartHorizontal, '위쪽 맞춤'], ['middle', AlignCenterHorizontal, '상하 가운데 맞춤'], ['bottom', AlignEndHorizontal, '아래쪽 맞춤']],
  [['across', AlignHorizontalSpaceAround, '가로 간격 고르게'], ['down', AlignVerticalSpaceAround, '세로 간격 고르게']],
]
const nodeTypes = { bead: Bead, note: NoteView, mark: MarkView }
/** 영역은 연결선보다도 뒤에 깔리고, 이름표와 테두리 말고는 눌리지 않아서 안쪽의 위젯을 그대로 쓸 수 있다. */
const BEHIND = { zIndex: -2, pointerEvents: 'none' as const }
const isNote = (id?: string | null) => useStore.getState().notes.some(n => n.id === id)
const TYPING = 'input, textarea'
const edgeTypes = { thread: Thread, through: Through }

export function Canvas() {
  const { nodes: gn, edges: ge, notes: gm, loaded } = useStore()
  const flow = useReactFlow()
  const [nodes, setNodes] = useState<AnyNode[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches, [])
  // 빈 곳을 끌면 마우스에서는 여러 위젯을 고르고, 손가락으로 쓰는 기기에서는 화면을 옮긴다.
  const [hand, setHand] = useState(touch)
  const fold = useMemo(() => folding(gm, ge), [gm, ge])
  // 저장소의 위젯을 화면용으로 옮긴다. 측정된 크기와 선택 상태는 유지한다.
  useEffect(() => {
    const add = fresh.id
    fresh.id = null
    setNodes(old => {
      const by = new Map(old.map(n => [n.id, n]))
      const base = (id: string) => { const n = by.get(id), hidden = fold.into.has(id); return { ...(n ?? {}), id, hidden, selected: add ? id === add : !hidden && !!n?.selected } }
      return [
        ...gm.map(n => {
          const open = n.kind === 'area' && !n.collapsed, arrow = n.kind === 'arrow'
          return {
            ...base(n.id), type: isMark(n.kind) ? 'mark' : 'note', position: { x: n.x, y: n.y }, data: n, initialHeight: n.h,
            width: shown(n).w, height: n.collapsed ? shown(n).h : open || isMark(n.kind) ? n.h : undefined,
            style: open ? BEHIND : arrow ? { pointerEvents: 'none' } : undefined, zIndex: isMark(n.kind) ? 5 : undefined, dragHandle: open ? '.tab, .rim' : arrow ? '.hit' : undefined,
          } as NoteNode
        }),
        ...gn.map(n => ({ ...base(n.id), type: 'bead', position: { x: n.x, y: n.y }, data: { type: n.type, title: n.title } }) as BeadNode),
      ]
    })
  }, [gn, gm, fold])
  const edges = useMemo(() => {
    const type = new Map(gn.map(n => [n.id, n.type]))
    return [
      ...fold.plain.map(e => ({ id: e.id, type: 'thread', source: e.from, target: e.to, selected: picked.has(e.id), data: { from: type.get(e.from)!, to: type.get(e.to)!, out: e.out, in: e.in } })),
      ...fold.through.map(t => ({ id: t.id, type: 'through', source: t.from, target: t.to, selectable: false, focusable: false, data: { from: type.get(t.edge.from)!, to: type.get(t.edge.to)! } })),
    ]
  }, [fold, gn, picked])
  const fit = useCallback((ms = 300) => void flow.fitView({ padding: '9%', maxZoom: 1.15, duration: ms }), [flow])
  useEffect(() => {
    if (!loaded) return
    // 빈 캔버스에 맞춤을 걸어 두면 첫 위젯을 놓는 순간 화면이 튄다.
    const t = setTimeout(() => { const s = useStore.getState(); if (s.nodes.length + s.notes.length) fit(0); else void flow.setViewport({ x: 0, y: 0, zoom: 1 }) }, 60)
    return () => clearTimeout(t)
  }, [loaded, fit, flow])
  const stored = () => new Map([...useStore.getState().nodes, ...useStore.getState().notes].map(n => [n.id, n]))
  /** 끄는 것을 따라 함께 움직일 것과 그 시작 자리. 영역은 이름표를 끌 때만 안의 것을 데려간다. */
  const tow = useRef(new Map<string, Point>())
  const startMove = (moved: AnyNode[]) => {
    const now = stored(), notes = useStore.getState().notes, ids = moved.map(n => n.id)
    const areas = notes.filter(n => n.kind === 'area' && ids.includes(n.id) && (n.collapsed || !press.current.rim || ids.length > 1)).map(n => n.id)
    tow.current = new Map([...carried(ids, areas, notes)].filter(i => !ids.includes(i) && now.has(i)).map(i => [i, { x: now.get(i)!.x, y: now.get(i)!.y }]))
  }
  const towed = (moved: AnyNode[]) => {
    const o = moved[0] && stored().get(moved[0].id)
    if (!o) return new Map<string, Point>()
    const dx = moved[0].position.x - o.x, dy = moved[0].position.y - o.y
    return new Map([...tow.current].map(([i, p]) => [i, { x: p.x + dx, y: p.y + dy }]))
  }
  const keepMove = (moved: AnyNode[]) => { if (!tow.current.size) return; const at = towed(moved); setNodes(l => l.map(n => (at.has(n.id) ? { ...n, position: at.get(n.id)! } : n))) }
  const commitMove = (moved: AnyNode[]) => {
    const now = stored(), all = new Map([...towed(moved), ...moved.map(n => [n.id, n.position] as const)])
    tow.current = new Map()
    const pos = new Map([...all].filter(([i, p]) => { const o = now.get(i); return o && (o.x !== p.x || o.y !== p.y) }))
    if (pos.size) moveNodes(pos)
  }
  const [ctx, setCtx] = useState<NodeMenuAt | null>(null)
  const closeCtx = useCallback(() => setCtx(null), [])
  const [boxing, setBoxing] = useState(false)
  /** 함께 맞출 것. 위젯에 붙은 메모와 영역 안의 것은 저마다 붙은 것을 따라간다. 위젯과 섞어 고른 숫자와 화살표는 제자리에 둔다. */
  const rows = useMemo(() => {
    const on = nodes.filter(n => n.selected && !n.hidden), ids = new Set(on.map(n => n.id))
    const led = new Set(gm.flatMap(a => (ids.has(a.id) ? a.memberIds ?? [] : [])))
    const own = on.filter(n => !led.has(n.id) && !(n.type !== 'bead' && ids.has(n.data.anchorId as string))), solid = own.filter(n => n.type === 'bead' || !isMark(n.data.kind))
    return solid.length ? solid : own
  }, [nodes, gm])
  const line = (how: Align) => {
    const now = stored(), notes = useStore.getState().notes, to = align(rows.map(n => ({ id: n.id, ...rectOf(n), ...(n.type === 'bead' ? { face: BALL } : {}) })), how)
    const pos = new Map<string, Point & { w?: number; h?: number }>()
    for (const [id, p] of to) {
      const o = now.get(id)!, dx = p.x - o.x, dy = p.y - o.y
      if (dx || dy) for (const i of carried([id], [id], notes)) { const q = now.get(i); if (q && !to.has(i)) pos.set(i, { x: q.x + dx, y: q.y + dy }); else if (i === id) pos.set(id, p) }
    }
    // 영역에 든 위젯이 밖으로 나가면 영역을 그만큼 늘린다.
    const size = new Map(nodes.map(n => [n.id, rectOf(n)])), at = (i: string) => ({ ...size.get(i)!, ...pos.get(i) })
    for (const a of notes) {
      if (a.kind !== 'area' || a.collapsed || !a.memberIds?.some(i => pos.has(i))) continue
      const r = { x: a.x, y: a.y, w: a.w, h: a.h, ...pos.get(a.id) }, all = a.memberIds.filter(i => size.has(i)).map(at)
      if (all.every(b => holds(r, b))) continue
      const x = Math.min(r.x, ...all.map(b => b.x - 20)), y = Math.min(r.y, ...all.map(b => b.y - 54))
      pos.set(a.id, { x, y, w: Math.max(r.x + r.w, ...all.map(b => b.x + b.w + 20)) - x, h: Math.max(r.y + r.h, ...all.map(b => b.y + b.h + 20)) - y })
    }
    if (pos.size) moveNodes(pos)
  }
  const leaving = useRef<string | null>(null), editing = useStore(s => s.naming)
  useEffect(() => {
    const id = leaving.current
    if (!id || editing === id || nodes.some(n => n.id === id && n.selected)) return
    leaving.current = null
    foldNote(id, true)
  }, [nodes, editing])
  const press = useRef({ x: 0, y: 0, moved: false, held: false, popup: false, rim: false, timer: 0 })
  /** 고른 위젯 위에서 열면 고른 것 모두에, 아니면 그 위젯 하나에 쓰는 메뉴를 연다. */
  const openCtx = (id: string, x: number, y: number) => {
    const chosen = nodes.filter(n => n.selected).map(n => n.id)
    const ids = chosen.includes(id) ? chosen : [id]
    setNodes(l => l.map(n => (!!n.selected === ids.includes(n.id) ? n : { ...n, selected: ids.includes(n.id) })))
    useStore.setState({ menu: null, edgeOpen: null })
    setCtx({ x, y, ids })
  }
  // 작게 보이는 휴대전화에서 메모를 고치면 글이 읽힐 만큼 다가간다. 아래쪽은 글자판이 가리므로 위쪽에 둔다.
  const naming = useStore(s => s.naming)
  useEffect(() => {
    const n = touch && naming && gm.find(n => n.id === naming)
    if (!n || flow.getZoom() > 0.8) return
    const r = document.querySelector('.canvas')!.getBoundingClientRect(), zoom = Math.min(1, (r.width - 32) / n.w)
    void flow.setViewport({ x: r.width / 2 - (n.x + n.w / 2) * zoom, y: Math.min(90, r.height * 0.15) - n.y * zoom, zoom }, { duration: 200 })
  }, [naming])
  const [adding, setAdding] = useState(false)
  const addBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!adding) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !addBox.current?.contains(e.target as HTMLElement)) setAdding(false) }
    addEventListener('pointerdown', off, true)
    addEventListener('keydown', off)
    return () => { removeEventListener('pointerdown', off, true); removeEventListener('keydown', off) }
  }, [adding])
  /** 보이는 화면에서 다른 것을 가리지 않는, (x, y)에 가장 가까운 빈자리의 가운데. 연결선도 되도록 비킨다. */
  const vacant = (w: number, h: number, big: boolean, want?: Point): Point => {
    const r = document.querySelector('.canvas')!.getBoundingClientRect()
    const a = flow.screenToFlowPosition({ x: r.left, y: r.top }), z = flow.screenToFlowPosition({ x: r.right, y: r.bottom })
    const cx = want?.x ?? (a.x + z.x) / 2, cy = want?.y ?? a.y + (z.y - a.y) * 0.45, near = touch ? 8 : 20
    const taken = nodes.filter(n => !n.hidden && (n.type === 'bead' || (n.data.kind !== 'arrow' && (big || n.data.kind !== 'area' || n.data.collapsed)))).map(rectOf)
    const tabs = gm.filter(n => n.kind === 'area' && !n.collapsed).map(n => ({ x: n.x, y: n.y, w: n.w, h: 44 }))
    const wires = [...document.querySelectorAll<SVGPathElement>('.thread .pipe')].flatMap(p => { const len = p.getTotalLength(); return Array.from({ length: Math.ceil(len / 24) + 1 }, (_, i) => p.getPointAtLength(Math.min(len, i * 24))) })
    const spots: { x: number; y: number; d: number }[] = []
    for (let x = a.x + w / 2 + near; x <= z.x - w / 2 - near; x += 24) for (let y = a.y + h / 2 + near + 46 / flow.getZoom(); y <= z.y - h / 2 - near - 62 / flow.getZoom(); y += 24) spots.push({ x, y, d: Math.hypot(x - cx, y - cy) + (wires.some(q => Math.abs(q.x - x) < w / 2 + 6 && Math.abs(q.y - y) < h / 2 + 6) ? (want ? 120 : 5000) : 0) })
    return spots.sort((p, q) => p.d - q.d).find(p => ![...taken, ...tabs].some(t => t.x < p.x + w / 2 + 10 && t.x + t.w > p.x - w / 2 - 10 && t.y < p.y + h / 2 + 10 && t.y + t.h > p.y - h / 2 - 10)) ?? { x: cx, y: cy }
  }
  /** 보이는 화면의 가운데에 놓는다. 위젯을 골라 둔 채로 영역을 넣으면 그 위젯들을 감싼다. */
  const placeNote = (pick: Pick) => {
    const kind = PICKS[pick].kind
    setAdding(false)
    const chosen = nodes.filter(n => n.selected && !n.hidden && (n.type === 'bead' || n.data.kind !== 'area')).map(n => n.id)
    setNodes(l => l.map(n => (n.selected ? { ...n, selected: false } : n)))
    if (kind === 'area' && chosen.length) return group(chosen)
    const p = vacant(...NOTE[kind].size, kind === 'area')
    addNote(kind, p.x, p.y, undefined, preset(pick))
  }
  const around = (ids: string[]) => { const b = flow.getNodesBounds(ids); return { x: Math.round(b.x - 34), y: Math.round(b.y - 62), w: Math.round(b.width + 68), h: Math.round(b.height + 90) } }
  /** 고른 것을 감싸는 영역을 만들고 묶는다. 붙어 있는 메모도 감싼다. */
  const group = (ids: string[]) => {
    const from = new Set(ids.flatMap(i => areaOf(i, gm)?.text || (areaOf(i, gm) ? ['이름 없는 영역'] : [])))
    setNodes(l => l.map(n => (n.selected ? { ...n, selected: false } : n)))
    addNote('area', 0, 0, around([...carried(ids, [], gm)]), {}, ids)
    if (from.size) toast(`[${[...from].join(', ')}]에 묶여 있던 것을 새 영역으로 옮겼어요.`)
  }
  const acts: NodeActs = {
    group,
    /** 위젯 곁의 빈자리에 붙은 메모를 놓는다. */
    memo: id => {
      const b = rectOf(nodes.find(n => n.id === id)!), [w, h] = NOTE.memo.size
      const p = vacant(w, h, false, { x: b.x + b.w + 30 + w / 2, y: b.y + b.h / 2 })
      addNote('memo', p.x, p.y, undefined, { anchorId: id })
    },
    fit: id => { const a = gm.find(n => n.id === id)!, all = inside(a, gm); if (all.length) editNote(id, around(all)) },
    loose: id => { const a = gm.find(n => n.id === id)!; return nodes.filter(n => !n.hidden && (n.type === 'bead' || (n.data.kind !== 'area' && !n.data.anchorId)) && !areaOf(n.id, gm) && holds(a, rectOf(n))).map(n => n.id) },
  }

  /* 숫자 찍기와 화살표 그리기. 켜 둔 동안 캔버스를 누르면 위젯 대신 도구가 받는다. */
  const [tool, setTool] = useState<'stamp' | 'arrow' | null>(null)
  const [draft, setDraft] = useState<[Point, Point] | null>(null)
  /** 도구를 켠 뒤로 찍은 숫자. 되돌려서 사라진 숫자는 다음에 다시 찍는다. */
  const [run, setRun] = useState<{ from: number; made: { id: string; no: number }[] }>({ from: 1, made: [] })
  /** 다음에 찍을 숫자의 색과 크기 */
  const [pen, setPen] = useState<{ color: NoteColor; w: number }>({ color: NOTE.stamp.color, w: NOTE.stamp.size[0] })
  /** 직접 적고 있는 다음 숫자. 지우고 다시 쓰는 동안은 비어 있을 수 있다. */
  const [typed, setTyped] = useState<string | null>(null)
  const next = (run.made.findLast(m => gm.some(n => n.id === m.id))?.no ?? run.from - 1) + 1
  const arm = (t: 'stamp' | 'arrow' | null) => {
    setAdding(false); setDraft(null); setTool(t)
    useStore.setState({ naming: null, aiming: null, menu: null, edgeOpen: null })
    if (t) setNodes(l => l.map(n => (n.selected ? { ...n, selected: false } : n)))
    const last = gm.findLast(n => n.kind === 'stamp')
    if (t === 'stamp' && last) setPen({ color: last.color, w: last.w })
    if (t === 'stamp') setRun({ from: Math.max(0, ...gm.filter(n => n.kind === 'stamp').map(n => Number(n.text) || 0)) + 1, made: [] })
  }
  const aiming = useStore(s => s.aiming)
  useEffect(() => {
    if (!tool && !aiming) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setTool(null); setDraft(null); useStore.setState({ aiming: null }) } }
    addEventListener('keydown', esc)
    return () => removeEventListener('keydown', esc)
  }, [tool, aiming])
  const here = (e: { clientX: number; clientY: number }) => flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
  const homeOf = (r: Rect) => gm.find(a => a.memberIds && !a.collapsed && holds(a, r))?.id
  const stampAt = (e: React.MouseEvent) => {
    const p = here(e), { w, color } = pen, r = { x: Math.round(p.x - w / 2), y: Math.round(p.y - w / 2), w, h: w }
    // 위젯 위에 찍은 숫자는 위젯을 옮길 때 따라간다.
    const bead = nodes.find(n => { if (n.type !== 'bead' || n.hidden) return false; const b = rectOf(n); return Math.abs(p.x - b.x - b.w / 2) < 46 && p.y > b.y - 8 && p.y < b.y + 84 })?.id
    const id = addMark({ kind: 'stamp', ...r, text: String(next), color, ...(bead ? { anchorId: bead } : {}) }, homeOf(r))
    if (id) setRun(s => ({ ...s, made: [...s.made, { id, no: next }] }))
  }
  const tapStamp = (e: React.MouseEvent) => { const p = press.current; if (tool === 'stamp' && !p.moved && !p.popup && (e.target as HTMLElement).matches('.react-flow__pane')) stampAt(e) }
  const drawArrow = (a: Point, b: Point) => {
    setDraft(null)
    if (Math.hypot(a.x - b.x, a.y - b.y) * flow.getZoom() < 14) return toast('화살표는 시작할 곳에서 가리킬 곳까지 끌어서 그려요.')
    const s = spanned(a, b), size = gm.findLast(n => n.kind === 'arrow')?.size
    addMark({ kind: 'arrow', ...s, text: '', ...(size ? { size } : {}) }, homeOf(s))
    setTool(null)
  }
  const remove = () => {
    const t = useStore.getState().edgeOpen, chosen = nodes.some(n => n.selected) || picked.size
    const n = !chosen && gm.find(n => tieId(n.id) === t)
    if (n) return attach(n.id, null)
    removeItems(nodes.filter(n => n.selected).map(n => n.id), [...picked])
  }

  /** 위젯은 창을 열고, 메모는 바로 고친다. */
  const show = (id: string) => (isNote(id) ? gm.find(n => n.id === id)?.kind !== 'arrow' && openNote(id) : openWindow(id))

  return (
    // 오른쪽 버튼으로 끌다가 위젯 위에서 놓아도 브라우저 메뉴가 뜨지 않게 한다.
    <div className={`canvas ${aiming ? 'aiming' : ''} ${tool === 'stamp' ? 'stamping' : ''}`} onContextMenu={e => e.preventDefault()} onKeyDown={e => {
      if ((e.target as HTMLElement).matches(TYPING)) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
      if (e.key === 'Enter') { const n = nodes.filter(n => n.selected); if (n.length === 1 && !(e.target as HTMLElement).matches('button')) { e.preventDefault(); show(n[0].id) } }
      if (e.key === 'F2') { const n = nodes.filter(n => n.selected); if (n.length === 1) { e.preventDefault(); if (n[0].type === 'bead') useStore.setState({ naming: n[0].id }); else show(n[0].id) } }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); const ids = nodes.filter(n => n.selected).map(n => n.id); if (ids.length) duplicate(ids, ids.length === 1 && !!gm.find(n => n.id === ids[0])?.collapsed) }
    }}
      onPointerDownCapture={e => {
        const p = press.current
        clearTimeout(p.timer)
        const now = useStore.getState()
        Object.assign(p, { x: e.clientX, y: e.clientY, moved: false, held: false, rim: !!(e.target as HTMLElement).closest('.rim'), popup: !!(now.edgeOpen || now.menu || now.naming || now.aiming || ctx) })
        // 쓰거나 고른 설명 메모는 바깥을 누르면 접는다. 서식 도구, 연결선, 화면 옮기기, 여러 개 고르기는 바깥으로 치지 않는다.
        const t = e.target as HTMLElement, chosen = nodes.filter(n => n.selected), memo = gm.find(n => n.id === (now.naming ?? (chosen.length === 1 ? chosen[0].id : '')))
        leaving.current = memo && tucks(memo) && !e.button && !now.aiming && !e.ctrlKey && !e.metaKey && !e.shiftKey && t.closest('.react-flow__pane') && !t.closest('.note-bar, .ties, .edge') && t.closest('.react-flow__node')?.getAttribute('data-id') !== memo.id ? memo.id : null
        // 아이폰은 길게 눌러도 메뉴 이벤트를 보내지 않아 직접 잰다.
        const id = (e.target as HTMLElement).closest('.react-flow__node')?.getAttribute('data-id')
        if (e.pointerType === 'mouse' || !e.isPrimary || !id || (e.target as HTMLElement).closest(TYPING)) return
        p.timer = window.setTimeout(() => { p.held = true; openCtx(id, p.x + 12, p.y + 12) }, 520)
      }}
      onPointerMoveCapture={e => { const p = press.current; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { p.moved = true; clearTimeout(p.timer) } }}
      onPointerUpCapture={e => {
        const p = press.current
        clearTimeout(p.timer)
        // 숫자를 찍는 중에는 빈 곳이나 위젯 위를 누르면 찍힌다. 찍힌 숫자를 누르면 그것이 골라지고, 끌면 화면이 움직인다.
        if (e.pointerType === 'mouse' && !e.button) tapStamp(e)
      }}
      // 손가락은 떼고 나서 클릭이 따로 오므로, 먼저 찍으면 그 클릭이 방금 찍은 숫자를 고른다.
      // 길게 눌러 메뉴를 연 손을 뗄 때 생기는 클릭은 누른 것으로 치지 않는다. 접은 메모가 펼쳐지지 않게 한다.
      onClickCapture={e => { if (press.current.held) { press.current.held = false; return e.stopPropagation() } if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse') tapStamp(e) }} onPointerCancelCapture={() => clearTimeout(press.current.timer)}
      onDragOver={e => { if (e.dataTransfer.types.includes('application/x-dstudio')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={e => {
        const type = e.dataTransfer.getData('application/x-dstudio')
        if (!Object.hasOwn(SPEC, type)) return
        e.preventDefault()
        const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
        addWidget(type, Math.round(p.x - 60), Math.round(p.y - 32))
      }}>
      <Many.Provider value={boxing || nodes.filter(n => n.selected).length > 1}><ReactFlow<AnyNode>
        onSelectionStart={() => setBoxing(true)} onSelectionEnd={() => setBoxing(false)}
        nodes={nodes} edges={edges as any} nodeTypes={nodeTypes} edgeTypes={edgeTypes as any}
        onNodesChange={c => {
          // 상자를 끌어 고를 때 영역은 통째로 들어와야 골라진다. 영역 안에서 위젯만 고르는 일이 더 많다.
          const box = document.querySelector('.react-flow__selection')?.getBoundingClientRect()
          if (box) for (const a of gm) if (a.kind === 'area' && !a.collapsed) {
            const r = document.querySelector(`.react-flow__node[data-id="${a.id}"]`)?.getBoundingClientRect()
            if (r && !(box.left <= r.left && box.top <= r.top && box.right >= r.right && box.bottom >= r.bottom)) for (const x of c.getForNode(a.id)) if (x.type === 'select' && x.selected) c.remove(x)
          }
          setNodes(n => c.applyTo(n))
        }}
        onEdgesChange={c => setPicked(new Set(c.applyTo(edges as any).filter((e: Edge) => e.selected).map((e: Edge) => e.id)))}
        onNodeDragStart={(_, __, moved) => startMove(moved)} onNodeDrag={(_, __, moved) => keepMove(moved)}
        onSelectionDragStart={(_, moved) => startMove(moved)} onSelectionDrag={(_, moved) => keepMove(moved)}
        onNodeDragStop={(_, __, moved) => commitMove(moved)}
        onSelectionDragStop={(_, moved) => commitMove(moved)}
        onNodeDoubleClick={(e, n) => { if (!(e.target as HTMLElement).closest('input, textarea, button, .note-bar')) show(n.id) }}
        onNodeClick={(e, n) => {
          if (aiming) { if (n.type === 'bead') attach(aiming, n.id); return }
          if (touch && n.selected && !press.current.held && !(e.target as HTMLElement).closest('input, textarea, button, .note-bar')) show(n.id) }}
        onNodeContextMenu={(e, n) => {
          if ((e.target as HTMLElement).matches(TYPING)) return e.stopPropagation()
          e.preventDefault()
          // 오른쪽 버튼으로 화면을 끌다가 위젯 위에서 놓은 것은 메뉴를 열려는 뜻이 아니다.
          if (!press.current.moved && !press.current.held) openCtx(n.id, e.clientX, e.clientY)
        }}
        onSelectionContextMenu={(e, l) => { e.preventDefault(); if (l.length && !press.current.moved && !press.current.held) openCtx(l[0].id, e.clientX, e.clientY) }}
        onEdgeContextMenu={(e, l) => { e.preventDefault(); if (!press.current.moved) useStore.setState({ edgeOpen: l.id, menu: null }) }}
        onMoveStart={closeCtx}
        onEdgeClick={(_, e) => useStore.setState({ edgeOpen: e.id })}
        onPaneClick={() => {
          if (tool === 'stamp') return
          // 빈 곳을 누르면 열린 창을 모두 닫는다. 메뉴가 떠 있었으면 메뉴만 닫고, 끌었을 때는 그대로 둔다.
          const { popup, moved } = press.current
          useStore.setState({ edgeOpen: null, menu: null, aiming: null, ...(popup || moved ? {} : { windows: [] }) })
        }}
        onPaneContextMenu={e => { e.preventDefault(); useStore.setState({ menu: { sx: e.clientX, sy: e.clientY, ...flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }) } }) }}
        onConnect={c => connect(c.source, c.target)}
        isValidConnection={c => canConnect(c.source, c.target)}
        onConnectEnd={(e, c) => {
          if (!c.fromNode || c.isValid) return
          const at = 'changedTouches' in e ? e.changedTouches[0] : e
          const out = c.fromHandle!.type === 'source'
          const over = document.elementFromPoint(at.clientX, at.clientY)
          // 점이 아니라 위젯 몸통에 놓아도 이어 준다. 이을 수 없으면 connect가 이유를 알려 준다.
          const id = over?.closest('.react-flow__node')?.getAttribute('data-id') ?? c.toNode?.id
          // 위젯에서 메모로 끌어도 이어진다.
          if (id && canTie(gm.find(n => n.id === id)?.kind)) return attach(id, c.fromNode.id)
          if (id && !isNote(id)) { if (id !== c.fromNode.id) out ? connect(c.fromNode.id, id) : connect(id, c.fromNode.id) }
          else if (over?.closest('.react-flow__pane') || isNote(id)) useStore.setState({ menu: { sx: at.clientX, sy: at.clientY, ...flow.screenToFlowPosition({ x: at.clientX, y: at.clientY }), [out ? 'from' : 'to']: c.fromNode.id } })
        }}
        connectionLineComponent={Loose} connectionRadius={34} deleteKeyCode={null} zoomOnDoubleClick={false}
        selectionOnDrag={!hand && tool !== 'stamp'} panOnDrag={hand || tool === 'stamp' ? [0, 1, 2] : [1, 2]} panOnScroll
        selectionMode={SelectionMode.Partial} minZoom={0.25} maxZoom={2} proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} color="#d9dce3" />
        <Ties all={tiesOf(nodes)} />
      </ReactFlow></Many.Provider>
      {!gn.length && !gm.length && <div className="blank"><h2>빈 캔버스예요</h2><p>{touch
        ? <>위젯 목록에서 <b>예제 데이터</b>나 <b>파일</b>을 눌러 시작하세요.<br />위젯 옆의 반원을 끌면 선으로 이을 수 있어요.</>
        : <>왼쪽에서 <b>예제 데이터</b>나 <b>파일</b>을 끌어다 놓으며 시작하세요.<br />빈 곳을 오른쪽 클릭하면 위젯을 바로 찾을 수 있어요.</>}</p></div>}
      {ctx && <NodeMenu at={ctx} close={closeCtx} acts={acts} />}
      {tool === 'arrow' && <div className="inkpad" aria-label="끌어서 화살표를 그려요"
        onWheel={e => document.querySelector('.react-flow__pane')?.dispatchEvent(new WheelEvent('wheel', e.nativeEvent))}
        onPointerDown={e => { if (e.button || !e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId); setDraft([here(e), here(e)]) }}
        onPointerMove={e => { if (draft && e.isPrimary) setDraft([draft[0], here(e)]) }}
        onPointerUp={e => { if (draft && e.isPrimary) drawArrow(draft[0], here(e)) }} onPointerCancel={() => setDraft(null)}>
        {draft && (() => { const r = document.querySelector('.canvas')!.getBoundingClientRect(), [a, b] = draft.map(p => { const q = flow.flowToScreenPosition(p); return { x: (q.x - r.left) / flow.getZoom(), y: (q.y - r.top) / flow.getZoom() } }), last = gm.findLast(n => n.kind === 'arrow'); return <svg className={`arrow c-${last?.color ?? 'pink'}`}><path className="shape" transform={`scale(${flow.getZoom()})`} d={arrowPath(a, b, last?.size)} /></svg> })()}
      </div>}
      {(tool || aiming) && <div className="tool-tip" role="status">
        {aiming ? <span>메모를 붙일 위젯을 누르세요</span> : tool === 'arrow' ? <span>끌어서 그리세요. 놓는 쪽이 화살촉이에요</span>
          : <><span className="say">누를 때마다 찍혀요</span><span className="next"><button aria-label="다음 숫자 줄이기" disabled={next <= 1} onClick={() => setRun({ from: next - 1, made: [] })}><Minus size={15} /></button><input className={`c-${pen.color}`} aria-label="다음 숫자" title="숫자를 직접 적을 수 있어요" inputMode="numeric" maxLength={3} value={typed ?? next} onFocus={e => e.target.select()} onBlur={() => setTyped(null)}
            onChange={e => { const v = e.target.value.replace(/\D/g, ''); setTyped(v); if (Number(v)) setRun({ from: Number(v), made: [] }) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} /><button aria-label="다음 숫자 늘리기" disabled={next >= 999} onClick={() => setRun({ from: next + 1, made: [] })}><Plus size={15} /></button></span>
            <span className="pens">{(Object.keys(MARK_COLORS) as NoteColor[]).map(c => <button key={c} className={`c-${c}`} aria-label={`찍을 색: ${MARK_COLORS[c]}`} title={MARK_COLORS[c]} aria-pressed={c === pen.color} onClick={() => setPen({ ...pen, color: c })}><i /></button>)}</span>
            <span className="next" role="group" aria-label="찍을 크기"><button aria-label="작게 찍기" title="작게 찍기" disabled={!stampStep(pen.w, -1)} onClick={() => setPen({ ...pen, w: stampStep(pen.w, -1)! })}><Minus size={15} /></button><small>크기</small><button aria-label="크게 찍기" title="크게 찍기" disabled={!stampStep(pen.w, 1)} onClick={() => setPen({ ...pen, w: stampStep(pen.w, 1)! })}><Plus size={15} /></button></span></>}
        <button className="end" onClick={() => { arm(null) }}>{tool === 'stamp' ? '끝내기' : '취소'}</button>
      </div>}
      {rows.length > 1 && !boxing && !tool && !aiming && !naming && <div className="tool-tip lines" role="toolbar" aria-label="정렬">
        <span className="say">{rows.length}개 정렬</span>
        {LINES.map((l, i) => <span key={i} className="next">{l.map(([how, Icon, name]) => <button key={how} aria-label={name} title={name} disabled={(how === 'across' || how === 'down') && rows.length < 3} onClick={() => line(how)}><Icon size={18} /></button>)}</span>)}
      </div>}
      <div className="zoom" ref={addBox}>
        {adding && <div className="adds" role="group" aria-label="메모 종류"><NotePicks pick={placeNote} /></div>}
        <button onClick={() => { arm(null); setHand(false) }} aria-pressed={!tool && !hand} aria-label="선택 도구" title="선택 도구: 빈 곳을 끌어 여러 위젯 고르기"><MousePointer2 size={18} /></button>
        <button onClick={() => { arm(null); setHand(true) }} aria-pressed={!tool && hand} aria-label="이동 도구" title="이동 도구: 끌어서 화면 옮기기 (선택 도구에서는 오른쪽 버튼을 누른 채 끌기)"><Hand size={18} /></button>
        <i />
        <button onClick={() => { arm(null); setAdding(!adding) }} aria-expanded={adding} className="wide" aria-label="메모 넣기" title="메모 넣기: 제목, 설명, 할 일, 질문, 영역"><StickyNote size={18} /><span>메모</span></button>
        <button onClick={() => arm(tool === 'stamp' ? null : 'stamp')} aria-pressed={tool === 'stamp'} className="wide" aria-label="숫자 찍기" title="숫자 찍기: 캔버스를 누를 때마다 1, 2, 3이 이어서 찍혀요"><em>1</em><span>숫자</span></button>
        <button onClick={() => arm(tool === 'arrow' ? null : 'arrow')} aria-pressed={tool === 'arrow'} className="wide" aria-label="화살표 그리기" title="화살표 그리기: 끌어서 그려요"><MoveUpRight size={18} /><span>화살표</span></button>
        <i />
        <button className="by" onClick={() => void flow.zoomIn({ duration: 150 })} aria-label="확대"><Plus size={18} /></button>
        <button className="by" onClick={() => void flow.zoomOut({ duration: 150 })} aria-label="축소"><Minus size={18} /></button>
        <button onClick={() => fit()} aria-label="전체 보기" title="전체 보기"><Maximize size={17} /></button>
      </div>
    </div>
  )
}
