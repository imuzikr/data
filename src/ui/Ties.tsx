import { createContext, useContext, useRef } from 'react'
import { Position, ViewportPortal, getBezierPath, useReactFlow } from '@xyflow/react'
import { Trash2 } from 'lucide-react'
import { NOTE, type NoteKind } from '../core/notes'
import { sidePoint, tie, type Rect, type Side } from '../core/noteLayout'
import { attach, tieId, toast, useStore } from '../store'

/** 선으로 위젯에 이을 수 있는 메모. 숫자 스탬프도 붙지만 위젯 위에 바로 놓이므로 선은 그리지 않는다. */
export const canTie = (k?: NoteKind) => k === 'memo' || k === 'question' || k === 'title'
const POS: Record<Side, Position> = { left: Position.Left, right: Position.Right, top: Position.Top, bottom: Position.Bottom }

/** 끌어서 위젯에 잇는 손잡이의 동작. 메모의 연결점과 선의 끝에서 함께 쓴다. */
export function usePull(id: string) {
  const flow = useReactFlow(), from = useRef({ x: 0, y: 0 })
  const at = (e: React.PointerEvent) => {
    const over = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest('.react-flow__node-bead')?.getAttribute('data-id')).find(Boolean) ?? null
    return { id, ...flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }), over }
  }
  const mine = () => useStore.getState().tying?.id === id
  return {
    onPointerDown: (e: React.PointerEvent) => { if (e.button) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); from.current = { x: e.clientX, y: e.clientY }; useStore.setState({ tying: at(e), edgeOpen: null, aiming: null, menu: null }) },
    onPointerMove: (e: React.PointerEvent) => { if (mine()) useStore.setState({ tying: at(e) }) },
    onPointerUp: (e: React.PointerEvent) => {
      if (!mine()) return
      const { over } = at(e), still = Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) < 6
      useStore.setState({ tying: null })
      // 끌지 않고 누르기만 했으면 이을 위젯을 눌러서 고르게 한다.
      if (still) useStore.setState({ aiming: id })
      else if (over) attach(id, over)
      else toast('위젯 위에 놓으면 메모가 이어져요.')
    },
    onPointerCancel: () => { if (mine()) useStore.setState({ tying: null }) },
    onClick: (e: React.MouseEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  }
}
/** 하나만 골랐는지. 여러 개를 함께 골랐거나 상자를 끌어 고르는 중이면 하나씩 고치는 도구를 띄우지 않는다. */
export const Many = createContext(false)
export const useAlone = () => !useContext(Many)
/** 메모 양옆의 연결점. 평소에는 메모지만 보이고, 마우스를 올리거나 고르면 나온다. */
export function Nubs({ id }: { id: string }) {
  const pull = usePull(id), live = useStore(s => s.tying?.id === id), alone = useAlone()
  return <>{(['left', 'right'] as const).map(s => <i key={s} className={`nub at-${s} ${live ? 'on' : alone ? '' : 'many'} nodrag nopan`} aria-label="위젯에 이을 연결점" title="끌어서 위젯에 이어요" {...pull} />)}</>
}

export interface Tied { id: string; kind: NoteKind; box: Rect; to?: { id: string; box: Rect } }
function Line({ n }: { n: Tied }) {
  const key = tieId(n.id), open = useStore(s => s.edgeOpen === key), pull = usePull(n.id)
  const t = tie(n.box, n.to!.box), [d, x, y] = getBezierPath({ sourceX: t.a.x, sourceY: t.a.y, sourcePosition: POS[t.from], targetX: t.b.x, targetY: t.b.y, targetPosition: POS[t.to], curvature: 0.35 })
  const toggle = () => useStore.setState({ edgeOpen: open ? null : key, menu: null })
  return <>
    <svg className={`ties ${open ? 'sel' : ''}`}>
      <g role="button" tabIndex={0} aria-label={`${NOTE[n.kind].name} 메모 연결선`} aria-expanded={open} onClick={e => { e.stopPropagation(); toggle() }} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); useStore.setState({ edgeOpen: key, menu: null }) }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle() } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); attach(n.id, null) } }}>
        <path className="reach" d={d} /><path className="string" d={d} />
      </g>
      <circle className="pin" cx={t.a.x} cy={t.a.y} r={3.5} /><circle className="pin" cx={t.b.x} cy={t.b.y} r={3.5} />
      <circle className="regrip nodrag nopan" cx={t.b.x} cy={t.b.y} r={12} aria-label="다른 위젯으로 옮겨 잇기" {...pull}><title>끌어서 다른 위젯에 이어요</title></circle>
    </svg>
    {open && <div className="edge open nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}><div className="pop"><p><b>메모 연결</b> 위젯을 옮기면 따라가요</p><button className="del" onClick={() => attach(n.id, null)}><Trash2 size={15} />연결 끊기</button></div></div>}
  </>
}
/** 메모와 위젯을 잇는 점선. 데이터가 흐르는 선처럼 굽고 눌리지만, 회색 점선이고 계산에는 쓰이지 않는다. */
export function Ties({ all }: { all: Tied[] }) {
  const live = useStore(s => s.tying), from = live && all.find(n => n.id === live.id)
  let d = ''
  if (live && from) {
    const side = live.x >= from.box.x + from.box.w / 2 ? 'right' : 'left', a = sidePoint(from.box, side)
    d = getBezierPath({ sourceX: a.x, sourceY: a.y, sourcePosition: POS[side], targetX: live.x, targetY: live.y, targetPosition: POS[side === 'right' ? 'left' : 'right'], curvature: 0.35 })[0]
  }
  // 끄는 동안에도 손잡이가 있는 선은 그대로 두어야 끌기가 끊기지 않는다. 흐리게만 한다.
  return <ViewportPortal>
    {all.map(n => n.to && <div key={n.id} className={live?.id === n.id ? 'loosed' : ''}><Line n={n} /></div>)}
    {d && <svg className="ties live"><path className="string" d={d} /><circle className="pin" cx={live!.x} cy={live!.y} r={5} /></svg>}
  </ViewportPortal>
}
