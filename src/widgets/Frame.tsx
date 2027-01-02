import { createContext, useContext, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Fact, NodeState } from '../engine/types'
import { useSize } from './parts'

/** 계산하는 쪽에서 정리해 보낸 정보. 창이 넣어 주면 왼쪽 패널이 꺼내 쓴다. */
export const About = createContext<NodeState['about']>(undefined)
const Narrow = createContext(false)

const Facts = ({ list }: { list: Fact[] }) => (
  <dl className="facts">{list.map(f => (
    <div key={f.label} className={f.warn ? 'warn' : ''} title={f.title || undefined}><dt>{f.label}</dt><dd>{f.value ? <><b>{f.value}</b>{f.sub && <> <small>{f.sub}</small></>}</> : '없음'}</dd></div>
  ))}</dl>
)

/** 왼쪽 패널 안에서 옵션을 묶는 단위. more는 좁은 창에서 접어 두는 덤이다. */
export function Part({ title, more, children }: { title: string; more?: boolean; children: ReactNode }) {
  const narrow = useContext(Narrow)
  const [open, set] = useState<boolean | null>(null)
  const on = open ?? !(more && narrow)
  return (
    <section className="slab">
      {more ? <h3><button aria-expanded={on} onClick={() => set(!on)}>{title}<ChevronDown size={16} /></button></h3> : <h3>{title}</h3>}
      {on && <div className="opts">{children}</div>}
    </section>
  )
}

/**
 * 위젯 창의 틀. 왼쪽에는 정보와 옵션, 오른쪽에는 표, 그래프, 결과를 둔다.
 * 창이 좁으면 왼쪽 패널이 위로 올라가고, 정보는 한 줄이 된다.
 */
export function Frame({ side, flush, children }: { side?: ReactNode; flush?: boolean; children?: ReactNode }) {
  const info = useContext(About)
  const [ref, { w }] = useSize<HTMLDivElement>()
  const [shut, setShut] = useState(false)
  // 보여 줄 결과가 없는 위젯은 패널이 창 전체를 쓴다.
  const solo = !children
  const narrow = !solo && w > 0 && w < 560
  const bare = !side && !info
  return (
    <div className={`frame${narrow ? ' stack' : ''}${flush ? ' fixed' : ''}${solo ? ' solo' : ''}`} ref={ref}>
      {!bare && <aside className="dock" aria-label="정보와 옵션">
        {info ? <section className="slab info"><h3>정보</h3><Facts list={info.base} />{info.made.length > 0 && <><h4>결과</h4><Facts list={info.made} /></>}</section>
          : !narrow && <section className="slab info"><h3>정보</h3><p>데이터가 생기면 여기에 정보가 나와요.</p></section>}
        {side && (narrow ? <><button className="fold-side" aria-expanded={!shut} onClick={() => setShut(!shut)}>옵션<ChevronDown size={16} /></button>{!shut && <Narrow.Provider value>{side}</Narrow.Provider>}</> : side)}
      </aside>}
      {!solo && <div className={flush ? 'body flush' : 'body'}>{children}</div>}
    </div>
  )
}
