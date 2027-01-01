import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, SelectionMode, getBezierPath, useConnection, useReactFlow,
  type ConnectionLineComponentProps, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react'
import { Award, Hand, Maximize, Minus, MousePointer2, Plus, Rows3, Shapes, Sparkles, Trash2 } from 'lucide-react'
import type { Signal } from '../engine/types'
import { SPEC, emptyHint, pairings } from '../engine/widgets'
import { addWidget, canConnect, connect, duplicate, moveNodes, openWindow, removeItems, rewire, useStore } from '../store'
import { COLOR, Tile } from './icons'

/** 연결선을 타고 흐르는 것의 그림. */
const CARGO: Record<Signal, typeof Rows3> = { data: Rows3, learner: Shapes, model: Sparkles, eval: Award }

type BeadNode = Node<{ type: string; title?: string }, 'bead'>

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
  return (
    <div className={`bead ${status} ${selected ? 'sel' : ''} ${hint}`} style={{ '--c': COLOR[spec.cat] } as React.CSSProperties}>
      <div className={`ball ds-node ${selected ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''}`}>
        {spec.inputs.length > 0 && <Handle type="target" position={Position.Left} aria-label={`${spec.name} 입력`} />}
        <Tile type={data.type} ready={status === 'done' || status === 'running'} />
        {spec.outputs.length > 0 && <Handle type="source" position={Position.Right} aria-label={`${spec.name} 출력`} />}
        {status === 'error' && <em aria-label="오류">!</em>}
      </div>
      <strong>{data.title || spec.name}</strong>
      <small title={r?.summary}>{r?.summary}</small>
    </div>
  )
})

const wide = (s: string) => [...s].reduce((w, c) => w + (c > '\u1100' ? 12 : c === ' ' ? 3.5 : 7.5), 0)

/** 이름표를 구슬의 어느 쪽에 적을지 정한다. 선을 덮지 않는 쪽 가운데 위젯과 가장 덜 겹치는 곳을 고른다. */
function place(x: number, y: number, dy: number, w: number, beads: { x: number; y: number }[]) {
  const spots = dy < 50 ? [['under', x - w / 2, y + 15], ['over', x - w / 2, y - 48]] as const : [['right', x + 17, y - 17], ['left', x - 17 - w, y - 17]] as const
  const clash = (l: number, t: number) => beads.reduce((sum, b) => {
    const hit = (bx: number, by: number, bw: number, bh: number) => Math.max(0, Math.min(l + w, bx + bw) - Math.max(l, bx)) * Math.max(0, Math.min(t + 34, by + bh) - Math.max(t, by))
    return sum + hit(b.x + 12, b.y, 96, 66) + hit(b.x + 8, b.y + 70, 104, 42)
  }, 0)
  return spots.reduce((best, s) => (clash(s[1], s[2]) < clash(best[1], best[2]) ? s : best))[0]
}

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
  // 데이터가 한 가지뿐인 연결은 이름표를 달지 않아 화면을 깨끗하게 둔다.
  const named = out.type !== 'data' || ['test', 'extra'].includes(inp.id) || a.outputs.filter(o => o.type === 'data').length > 1
  const note = full ? amount : from === 'done' ? emptyHint(d.from, d.out) : from === 'error' ? '앞 위젯을 확인해 주세요' : from === 'running' ? '계산 중' : '앞 위젯을 기다려요'
  const Cargo = CARGO[out.type]
  // 글이 선을 가리지 않도록, 기울어진 선에서는 비어 있는 쪽으로 비켜 적는다.
  const beads = useStore(s => s.nodes)
  const side = useMemo(() => place(x, y, Math.abs(p.targetY - p.sourceY), Math.max(wide(label), wide(note)), beads), [x, y, p.targetY, p.sourceY, label, note, beads])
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
      <g className={`thread ${full ? 'on' : ''} ${running ? 'run' : ''} ${p.selected || open ? 'sel' : ''}`}>
        <BaseEdge path={path} interactionWidth={26} className="pipe" style={stroke} />
        <path d={path} className={full ? 'stream' : 'hollow'} />
      </g>
      <EdgeLabelRenderer>
        <div className={`edge ${open ? 'open' : ''} nodrag nopan`} style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}>
          {(named || open) && (
            <button className={`cargo ${full ? 'on' : ''} ${side}`} style={{ '--c': COLOR[a.cat] } as React.CSSProperties} aria-expanded={open} aria-label={`${label}, ${note}`} onClick={() => useStore.setState({ edgeOpen: open ? null : p.id })}>
              <i><Cargo size={13} strokeWidth={2.4} /></i>
              <span><b>{label}</b><small>{note}</small></span>
            </button>
          )}
          {open && (
            <div className={flip ? 'pop flip' : 'pop'} ref={pop}>
              {all.length > 1 && <p>무엇을 보낼까요?</p>}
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
  const remove = () => removeItems(nodes.filter(n => n.selected).map(n => n.id), [...picked])

  return (
    // 오른쪽 버튼으로 끌다가 위젯 위에서 놓아도 브라우저 메뉴가 뜨지 않게 한다.
    <div className="canvas" onContextMenu={e => e.preventDefault()} onKeyDown={e => {
      if ((e.target as HTMLElement).matches('input')) return
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
      if (e.key === 'Enter') { const n = nodes.filter(n => n.selected); if (n.length === 1 && !(e.target as HTMLElement).matches('button')) openWindow(n[0].id) }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); const ids = nodes.filter(n => n.selected).map(n => n.id); if (ids.length) duplicate(ids) }
    }}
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
        onNodeClick={(_, n) => { if (touch && n.selected) openWindow(n.id) }}
        onEdgeClick={(_, e) => useStore.setState({ edgeOpen: e.id })}
        onPaneClick={() => useStore.setState({ edgeOpen: null, menu: null })}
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
      {!gn.length && <div className="blank"><h2>빈 캔버스예요</h2><p>왼쪽에서 <b>예제 데이터</b>나 <b>파일</b>을 끌어다 놓으며 시작하세요.<br />빈 곳을 오른쪽 클릭하면 위젯을 바로 찾을 수 있어요.</p></div>}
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
