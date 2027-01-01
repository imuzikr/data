import { AlertTriangle } from 'lucide-react'
import { josa } from '../core/table'
import { sayLost, unseenRows, type Columns, type Cover } from '../ml/cover'
import { useSet } from './parts'

const list = (v: string[]) => v.slice(0, 5).join(', ') + (v.length > 5 ? ` 등 ${v.length}가지` : '')
const tail = (word: string, closed: string, open: string) => josa(word, closed, open).slice(word.length)

/** 몇 행으로 채점했는지 밝힌다. 처음 보는 정답이 있으면 나머지만 채점할지 사용자가 고른다. */
export function CoverNote({ id, cover: c, held, what = '시험 데이터' }: { id: string; cover: Cover; held?: boolean; what?: string }) {
  const set = useSet(id)
  const names = c.unseen.map(u => u.name), k = unseenRows(c)
  if (held) return (
    <div className="ask" role="alert"><AlertTriangle size={20} /><div>
      <p><b>{what} {c.total.toLocaleString()}행 중 {k.toLocaleString()}행의 정답 {list(names)}{tail(list(names), '은', '는')} 학습 데이터에 없어요.</b> {c.used ? `배운 적 없는 답은 맞힐 수 없어서 점수를 잠시 미뤘어요. 데이터를 확인하거나 나머지 ${c.used.toLocaleString()}행만 평가할 수 있어요.` : '채점할 수 있는 행이 없어요. 데이터를 확인해 주세요.'}</p>
      {c.blank > 0 && <p>정답이 비어 있는 {c.blank.toLocaleString()}행도 채점에서 빠집니다.</p>}
      {c.used > 0 && <button className="ghost" onClick={() => set({ partial: names })}>나머지 {c.used.toLocaleString()}행만 평가하기</button>}
    </div></div>
  )
  if (c.used === c.total) return null
  return (
    <div className="ask mild"><div>
      <p><b>{what} {c.total.toLocaleString()}행 중 {c.used.toLocaleString()}행만 평가했어요.</b>{k > 0 && ` 학습 데이터에 없던 정답 ${list(names)} ${k.toLocaleString()}행을 뺐어요.`}{c.blank > 0 && ` 정답이 비어 있는 ${c.blank.toLocaleString()}행${k > 0 ? '도' : '을'} 뺐어요.`}</p>
      {k > 0 && <button className="ghost" onClick={() => set({ partial: [] })}>다시 보류하기</button>}
    </div></div>
  )
}

/** 학습에 쓴 열을 찾지 못해 멈춘 모델. 일부 열만 없으면 채워서 진행할지 고른다. */
export function ColumnNote({ id, stopped, filled }: { id: string; stopped: { name: string; columns: Columns }[]; filled: string[] }) {
  const set = useSet(id)
  const some = [...new Set(stopped.filter(s => s.columns.found).flatMap(s => s.columns.lost.map(l => l.name)))]
  // 같은 까닭으로 멈춘 모델은 한 번만 말한다.
  const why = [...new Set(stopped.map(s => sayLost(s.columns)))]
  return (
    <>
      {stopped.length > 0 && <div className="ask" role="alert"><AlertTriangle size={20} /><div>
        {why.map(w => <p key={w}><b>{stopped.filter(s => sayLost(s.columns) === w).map(s => s.name).join(', ')}</b> 예측을 멈췄어요. {w}</p>)}
        <p>예측 데이터의 열 이름과 자료형을 확인해 주세요. [파일] 위젯에서 자료형을 바꿀 수 있어요.</p>
        {some.length > 0 && <><button className="ghost" onClick={() => set({ fill: [...new Set([...filled, ...some])] })}>없는 열을 채우고 예측하기</button><small>모든 행에 학습 데이터의 평균이나 가장 흔한 값을 똑같이 넣습니다. 예측이 덜 정확해질 수 있어요.</small></>}
      </div></div>}
      {filled.length > 0 && <div className="ask mild"><div><p><b>{list(filled)}</b>{tail(list(filled), '은', '는')} 예측 데이터에서 찾지 못해 학습 데이터의 평균이나 가장 흔한 값으로 채웠어요.</p><button className="ghost" onClick={() => set({ fill: [] })}>채우지 않기</button></div></div>}
    </>
  )
}
