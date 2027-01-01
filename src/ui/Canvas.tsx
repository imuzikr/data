import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, SelectionMode, getBezierPath, useConnection, useReactFlow,
  type ConnectionLineComponentProps, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { Hand, Maximize, Minus, MousePointer2, Plus, Settings2, Trash2 } from 'lucide-react'
import { SPEC, emptyHint, pairings } from '../engine/widgets'
import { addWidget, canConnect, connect, duplicate, moveNodes, openWindow, removeItems, rename, rewire, useStore } from '../store'
import { COLOR, Tile } from './icons'
import { NodeMenu, type NodeMenuAt } from './NodeMenu'

type BeadNode = Node<{ type: string; title?: string }, 'bead'>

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

const Bead = memo(({ id, data, selected, dragging }: NodeProps<BeadNode>) => {
  const spec = SPEC[data.type]
  const r = useStore(s => s.results[id])
  // 선을 끄는 동안 이을 수 있는 위젯은 밝히고 나머지는 흐리게 한다.
  const hint = useConnection(c => {
    if (!c.inProgress || c.fromNode.id === id) return ''
    const ok = c.fromHandle.type === 'source' ? canConnect(c.fromNode.id, id) : canConnect(id, c.fromNode.id)
    return ok ? 'ok' : 'dim'
  })
  const status = r?.status ?? 'waiting'
  const naming = useStore(s => s.naming === id)
  return (
    <div className={`bead ${status} ${selected ? 'sel' : ''} ${hint}`} style={{ '--c': COLOR[spec.cat] } as React.CSSProperties}>
      <div className={`ball ds-node ${selected ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''}`}>
        {spec.inputs.length > 0 && <Handle type="target" position={Position.Left} aria-label={`${spec.name} 입력`} />}
        <Tile type={data.type} ready={status === 'done' || status === 'running'} />
        {spec.outputs.length > 0 && <Handle type="source" position={Position.Right} aria-label={`${spec.name} 출력`} />}
        {status === 'error' && <em aria-label="오류">!</em>}
        {status === 'ready' && <em className="set" aria-label="학습기 준비" title="데이터 없이 학습기 설정만 보내고 있어요"><Settings2 size={13} /></em>}
        {status === 'held' && <em className="look" aria-label="확인 필요">!</em>}
      </div>
      {naming ? <NameInput id={id} value={data.title || spec.name} /> : <strong>{data.title || spec.name}</strong>}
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

const nodeTypes = { bead: Bead }
const edgeTypes = { thread: Thread }

export function Canvas() {
  const { nodes: gn, edges: ge, loaded } = useStore()
  const flow = useReactFlow()
  const [nodes, setNodes] = useState<BeadNode[]>([])
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches, [])
  // 빈 곳을 끌면 마우스에서는 여러 위젯을 고르고, 손가락으로 쓰는 기기에서는 화면을 옮긴다.
  const [hand, setHand] = useState(touch)
  // 저장소의 위젯을 화면용으로 옮긴다. 측정된 크기와 선택 상태는 유지한다.
  useEffect(() => {
    setNodes(old => {
      const by = new Map(old.map(n => [n.id, n]))
      return gn.map(n => ({ ...(by.get(n.id) ?? {}), id: n.id, type: 'bead', position: { x: n.x, y: n.y }, data: { type: n.type, title: n.title } }) as BeadNode)
    })
  }, [gn])
  const edges = useMemo(() => {
    const type = new Map(gn.map(n => [n.id, n.type]))
    return ge.map(e => ({ id: e.id, type: 'thread', source: e.from, target: e.to, selected: picked.has(e.id), data: { from: type.get(e.from)!, to: type.get(e.to)!, out: e.out, in: e.in } }))
  }, [ge, gn, picked])
  const fit = useCallback((ms = 300) => void flow.fitView({ padding: '9%', maxZoom: 1.15, duration: ms }), [flow])
  useEffect(() => {
    if (!loaded) return
    // 빈 캔버스에 맞춤을 걸어 두면 첫 위젯을 놓는 순간 화면이 튄다.
    const t = setTimeout(() => { if (useStore.getState().nodes.length) fit(0); else void flow.setViewport({ x: 0, y: 0, zoom: 1 }) }, 60)
    return () => clearTimeout(t)
  }, [loaded, fit, flow])
  const commitMove = (moved: BeadNode[]) => {
    const now = new Map(useStore.getState().nodes.map(n => [n.id, n]))
    const pos = new Map(moved.filter(n => { const o = now.get(n.id); return o && (o.x !== n.position.x || o.y !== n.position.y) }).map(n => [n.id, n.position]))
    if (pos.size) moveNodes(pos)
  }
  const [ctx, setCtx] = useState<NodeMenuAt | null>(null)
  const closeCtx = useCallback(() => setCtx(null), [])
  const press = useRef({ x: 0, y: 0, moved: false, held: false, popup: false, timer: 0 })
  /** 고른 위젯 위에서 열면 고른 것 모두에, 아니면 그 위젯 하나에 쓰는 메뉴를 연다. */
  const openCtx = (id: string, x: number, y: number) => {
    const chosen = nodes.filter(n => n.selected).map(n => n.id)
    const ids = chosen.includes(id) ? chosen : [id]
    setNodes(l => l.map(n => (!!n.selected === ids.includes(n.id) ? n : { ...n, selected: ids.includes(n.id) })))
    useStore.setState({ menu: null, edgeOpen: null })
    setCtx({ x, y, ids })
  }
  const remove = () => removeItems(nodes.filter(n => n.selected).map(n => n.id), [...picked])

  return (
    // 오른쪽 버튼으로 끌다가 위젯 위에서 놓아도 브라우저 메뉴가 뜨지 않게 한다.
    <div className="canvas" onContextMenu={e => e.preventDefault()} onKeyDown={e => {
      if ((e.target as HTMLElement).matches('input')) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
      if (e.key === 'Enter') { const n = nodes.filter(n => n.selected); if (n.length === 1 && !(e.target as HTMLElement).matches('button')) openWindow(n[0].id) }
      if (e.key === 'F2') { const n = nodes.filter(n => n.selected); if (n.length === 1) { e.preventDefault(); useStore.setState({ naming: n[0].id }) } }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); const ids = nodes.filter(n => n.selected).map(n => n.id); if (ids.length) duplicate(ids) }
    }}
      onPointerDownCapture={e => {
        const p = press.current
        clearTimeout(p.timer)
        const now = useStore.getState()
        Object.assign(p, { x: e.clientX, y: e.clientY, moved: false, held: false, popup: !!(now.edgeOpen || now.menu || now.naming || ctx) })
        // 아이폰은 길게 눌러도 메뉴 이벤트를 보내지 않아 직접 잰다.
        const id = (e.target as HTMLElement).closest('.react-flow__node')?.getAttribute('data-id')
        if (e.pointerType === 'mouse' || !e.isPrimary || !id || (e.target as HTMLElement).closest('input')) return
        p.timer = window.setTimeout(() => { p.held = true; openCtx(id, p.x + 12, p.y + 12) }, 520)
      }}
      onPointerMoveCapture={e => { const p = press.current; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) { p.moved = true; clearTimeout(p.timer) } }}
      onPointerUpCapture={() => clearTimeout(press.current.timer)} onPointerCancelCapture={() => clearTimeout(press.current.timer)}
      onDragOver={e => { if (e.dataTransfer.types.includes('application/x-dstudio')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDrop={e => {
        const type = e.dataTransfer.getData('application/x-dstudio')
        if (!Object.hasOwn(SPEC, type)) return
        e.preventDefault()
        const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })
        addWidget(type, Math.round(p.x - 60), Math.round(p.y - 32))
      }}>
      <ReactFlow<BeadNode>
        nodes={nodes} edges={edges as any} nodeTypes={nodeTypes} edgeTypes={edgeTypes as any}
        onNodesChange={c => setNodes(n => c.applyTo(n))}
        onEdgesChange={c => setPicked(new Set(c.applyTo(edges as any).filter((e: Edge) => e.selected).map((e: Edge) => e.id)))}
        onNodeDragStop={(_, __, moved) => commitMove(moved)}
        onSelectionDragStop={(_, moved) => commitMove(moved)}
        onNodeDoubleClick={(_, n) => openWindow(n.id)}
        onNodeClick={(_, n) => { if (touch && n.selected && !press.current.held) openWindow(n.id) }}
        onNodeContextMenu={(e, n) => {
          if ((e.target as HTMLElement).matches('input')) return e.stopPropagation()
          e.preventDefault()
          // 오른쪽 버튼으로 화면을 끌다가 위젯 위에서 놓은 것은 메뉴를 열려는 뜻이 아니다.
          if (!press.current.moved && !press.current.held) openCtx(n.id, e.clientX, e.clientY)
        }}
        onSelectionContextMenu={(e, l) => { e.preventDefault(); if (l.length && !press.current.moved && !press.current.held) openCtx(l[0].id, e.clientX, e.clientY) }}
        onEdgeContextMenu={(e, l) => { e.preventDefault(); if (!press.current.moved) useStore.setState({ edgeOpen: l.id, menu: null }) }}
        onMoveStart={closeCtx}
        onEdgeClick={(_, e) => useStore.setState({ edgeOpen: e.id })}
        onPaneClick={() => {
          // 빈 곳을 누르면 열린 창을 모두 닫는다. 메뉴가 떠 있었으면 메뉴만 닫고, 끌었을 때는 그대로 둔다.
          const { popup, moved } = press.current
          useStore.setState({ edgeOpen: null, menu: null, ...(popup || moved ? {} : { windows: [] }) })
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
          if (id) { if (id !== c.fromNode.id) out ? connect(c.fromNode.id, id) : connect(id, c.fromNode.id) }
          else if (over?.closest('.react-flow__pane')) useStore.setState({ menu: { sx: at.clientX, sy: at.clientY, ...flow.screenToFlowPosition({ x: at.clientX, y: at.clientY }), [out ? 'from' : 'to']: c.fromNode.id } })
        }}
        connectionLineComponent={Loose} connectionRadius={34} deleteKeyCode={null} zoomOnDoubleClick={false}
        selectionOnDrag={!hand} panOnDrag={hand ? [0, 1, 2] : [1, 2]} panOnScroll
        selectionMode={SelectionMode.Partial} minZoom={0.25} maxZoom={2} proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.6} color="#d9dce3" />
      </ReactFlow>
      {!gn.length && <div className="blank"><h2>빈 캔버스예요</h2><p>{touch
        ? <>위젯 목록에서 <b>예제 데이터</b>나 <b>파일</b>을 눌러 시작하세요.<br />위젯 옆의 반원을 끌면 선으로 이을 수 있어요.</>
        : <>왼쪽에서 <b>예제 데이터</b>나 <b>파일</b>을 끌어다 놓으며 시작하세요.<br />빈 곳을 오른쪽 클릭하면 위젯을 바로 찾을 수 있어요.</>}</p></div>}
      {ctx && <NodeMenu at={ctx} close={closeCtx} />}
      <div className="zoom">
        <button onClick={() => setHand(false)} aria-pressed={!hand} aria-label="선택 도구" title="선택 도구: 빈 곳을 끌어 여러 위젯 고르기"><MousePointer2 size={18} /></button>
        <button onClick={() => setHand(true)} aria-pressed={hand} aria-label="이동 도구" title="이동 도구: 끌어서 화면 옮기기 (선택 도구에서는 오른쪽 버튼을 누른 채 끌기)"><Hand size={18} /></button>
        <i />
        <button onClick={() => void flow.zoomIn({ duration: 150 })} aria-label="확대"><Plus size={18} /></button>
        <button onClick={() => void flow.zoomOut({ duration: 150 })} aria-label="축소"><Minus size={18} /></button>
        <button onClick={() => fit()} aria-label="전체 보기" title="전체 보기"><Maximize size={17} /></button>
      </div>
    </div>
  )
}
