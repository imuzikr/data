import { useState } from 'react'
import type { Table } from '../core/table'
import { Check, Pick, Seg, Slide, useSet, type ViewProps } from './parts'
import { Grid } from './Grid'

const METRICS: Record<string, { name: string; long: string; about: string; low?: boolean }> = {
  ca: { name: '정확도', long: 'Accuracy', about: '전체 가운데 맞힌 비율입니다. 한 범주가 아주 많으면 높아 보일 수 있어요.' },
  auc: { name: 'AUC', long: 'Area Under ROC Curve', about: '맞는 쪽에 더 높은 확률을 준 정도입니다. 0.5면 찍기, 1이면 완벽입니다.' },
  f1: { name: 'F1', long: 'F1 score', about: '정밀도와 재현율을 함께 본 점수입니다. 둘 중 하나만 낮아도 떨어집니다.' },
  precision: { name: '정밀도', long: 'Precision', about: '그렇다고 예측한 것 가운데 정말 그런 비율입니다.' },
  recall: { name: '재현율', long: 'Recall', about: '실제로 그런 것 가운데 찾아낸 비율입니다.' },
  mcc: { name: 'MCC', long: 'Matthews correlation', about: '범주 수가 치우쳐도 믿을 만한 점수입니다. 0이면 찍기, 1이면 완벽입니다.' },
  r2: { name: 'R²', long: 'R squared', about: '숫자의 변화를 얼마나 설명하는지입니다. 1이면 완벽, 0이면 평균만 말하는 것과 같아요.' },
  rmse: { name: 'RMSE', long: 'Root mean squared error', about: '예측이 빗나간 크기입니다. 크게 틀리면 더 많이 벌점을 줍니다. 작을수록 좋아요.', low: true },
  mae: { name: 'MAE', long: 'Mean absolute error', about: '예측이 평균적으로 빗나간 크기입니다. 작을수록 좋아요.', low: true },
  mse: { name: 'MSE', long: 'Mean squared error', about: '오차를 제곱해 평균한 값입니다. 작을수록 좋아요.', low: true },
}
type Run = { name: string; by?: Record<string, number>[]; scores: Record<string, number> | null; error?: string }

function Scores({ runs, kind }: { runs: Run[]; kind: string }) {
  const keys = kind === 'cat' ? ['ca', 'auc', 'f1', 'precision', 'recall', 'mcc'] : ['r2', 'rmse', 'mae', 'mse']
  const [by, setBy] = useState(keys[0])
  const key = keys.includes(by) ? by : keys[0]
  const m = METRICS[key]
  const ok = runs.filter(r => r.scores && !r.error)
  const sorted = [...ok].sort((a, b) => (m.low ? 1 : -1) * (a.scores![key] - b.scores![key]))
  const top = Math.max(...ok.map(r => Math.abs(r.scores![key])), m.low ? 0 : 1)
  const show = (v: number) => (Number.isNaN(v) ? '없음' : Math.abs(v) >= 100 ? v.toFixed(1) : v.toFixed(3))
  return (
    <div className="scores">
      <div className="xs"><table>
        <thead><tr><th>모델</th>{keys.map(k => <th key={k}><button aria-pressed={k === key} title={METRICS[k].long} onClick={() => setBy(k)}>{METRICS[k].name}</button></th>)}</tr></thead>
        <tbody>{sorted.map((r, i) => (
          <tr key={r.name} className={i === 0 && ok.length > 1 ? 'best' : ''}><th>{r.name}</th>{keys.map(k => <td key={k} className={k === key ? 'on' : ''}>{k === key && <i style={{ width: `${Math.max(0, (Math.abs(r.scores![k]) / top) * 100)}%` }} />}<span>{show(r.scores![k])}</span></td>)}</tr>
        ))}</tbody>
      </table></div>
      <p className="note"><b>{m.name}</b> {m.about}</p>
      {runs.filter(r => r.error).map(r => <p key={r.name} className="alert">{r.name}: {r.error}</p>)}
    </div>
  )
}

export function TestView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const cls: number = view?.target.cats?.indexOf(s.cls) ?? -1
  return (
    <div className="body">
      <Seg label="시험 방법" value={s.scheme} options={[['cv', '교차 검증'], ['loo', '하나씩 빼기'], ['split', '무작위 분할'], ['test', '시험 데이터'], ['train', '학습 데이터 그대로']]} onChange={scheme => set({ scheme })} />
      {s.scheme === 'cv' && <Slide label="묶음 수" value={s.folds} min={2} max={20} onChange={folds => set({ folds })} help={`데이터를 ${s.folds}묶음으로 나누고, 번갈아 한 묶음씩 시험을 봅니다.`} />}
      {s.scheme === 'split' && <Slide label="학습에 쓸 비율" value={s.trainPct} min={10} max={95} step={5} onChange={trainPct => set({ trainPct })} show={v => `${v}%`} />}
      {s.scheme === 'split' && <Slide label="되풀이할 횟수" value={s.repeats} min={1} max={20} onChange={repeats => set({ repeats })} help="나누기를 여러 번 새로 해서 운에 따른 차이를 줄입니다." />}
      {(s.scheme === 'cv' || s.scheme === 'split') && (!view || view.target.kind === 'cat') && <Check label="나눌 때 목표의 비율 유지하기" on={s.stratify} set={stratify => set({ stratify })} />}
      {s.scheme === 'loo' && <p className="note">한 행만 빼고 학습한 뒤 그 행을 맞히는 일을 행마다 되풀이합니다. 데이터가 적을 때 좋지만 오래 걸려요.</p>}
      {s.scheme === 'train' && <p className="note">이미 답을 본 데이터로 시험을 보는 셈이라 점수가 실제보다 높게 나옵니다.</p>}
      {s.scheme === 'test' && !view && <p className="note">시험용 데이터를 이 위젯에 한 번 더 이으면 됩니다.</p>}
      {view ? <>{view.target.kind === 'cat' && <Pick label="점수를 볼 범주" value={cls < 0 ? '' : s.cls} none="전체 (범주별 평균)" options={view.target.cats} onChange={cls => set({ cls })} />}<Scores runs={cls < 0 ? view.runs : view.runs.map((r: Run) => ({ ...r, scores: r.by?.[cls] ?? null }))} kind={view.target.kind} /><p className="lead">목표 "{view.target.name}" · {view.n.toLocaleString()}행으로 평가</p></>
        : <p className="note">데이터와 모델 위젯을 하나 이상 이어 주세요. 모델을 여러 개 이으면 나란히 비교합니다.</p>}
    </div>
  )
}

export function PredictView({ view }: ViewProps) {
  const t: Table = view.table
  const scored = view.scores.filter((r: Run) => r.scores)
  return (
    <div className="body flush">
      {scored.length > 0 && <div className="pad"><Scores runs={scored.filter((r: { kind: string }) => r.kind === scored[0].kind)} kind={scored[0].kind} /><p className="lead">학습에 쓴 데이터를 그대로 예측하면 점수가 실제보다 높게 나와요.</p></div>}
      <Grid t={{ ...t, cols: [...t.cols.filter(c => view.added.includes(c.name)), ...t.cols.filter(c => c.role === 'target'), ...t.cols.filter(c => !view.added.includes(c.name) && c.role !== 'target')] }} groups={view.groups} />
    </div>
  )
}

export function ConfusionView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const [show, setShow] = useState<'n' | 'r' | 'c'>('n')
  const m: number[][] = view.matrix
  const cats: string[] = view.cats
  const sel = new Set<string>(s.cells)
  const row = m.map(r => r.reduce((a, b) => a + b, 0))
  const col = cats.map((_, j) => m.reduce((a, r) => a + r[j], 0))
  const flip = (k: string) => { const n = new Set(sel); n.has(k) ? n.delete(k) : n.add(k); set({ cells: [...n] }) }
  const pick = (f: (i: number, j: number) => boolean) => set({ cells: cats.flatMap((_, i) => cats.flatMap((_, j) => (f(i, j) ? [`${i}-${j}`] : []))) })
  return (
    <div className="body">
      <div className="controls bare">
        <Seg label="모델" value={String(Math.min(s.run, view.names.length - 1))} options={view.names.map((n: string, i: number) => [String(i), n])} onChange={v => set({ run: +v })} />
        <Seg label="표시" value={show} options={[['n', '개수'], ['r', '실제 가운데 비율'], ['c', '예측 가운데 비율']]} onChange={setShow} />
      </div>
      <div className="xs"><table className="matrix">
        <thead><tr><td colSpan={2} rowSpan={2} /><th colSpan={cats.length} className="axis">예측</th><td /></tr><tr>{cats.map(c => <th key={c}>{c}</th>)}<td>합계</td></tr></thead>
        <tbody>
          {m.map((r, i) => (
            <tr key={i}>{i === 0 && <th rowSpan={cats.length} className="axis side"><span>실제</span></th>}<th>{cats[i]}</th>
              {r.map((v, j) => {
                const all = show === 'c' ? col[j] : row[i], p = all ? v / all : 0
                return <td key={j}><button aria-pressed={sel.has(`${i}-${j}`)} aria-label={`실제 ${cats[i]}, 예측 ${cats[j]}: ${v}개`} onClick={() => flip(`${i}-${j}`)}
                  className={p > 0.55 ? 'deep' : ''} style={{ background: v ? `color-mix(in oklab, ${i === j ? '#1f7f68' : '#d2412f'} ${Math.round(12 + 88 * p)}%, #fff)` : '#f4f5f7' }}>{show !== 'n' ? `${(p * 100).toFixed(p && p < 0.1 ? 1 : 0)}%` : v}</button></td>
              })}<td>{row[i]}</td></tr>
          ))}
          <tr><td colSpan={2}>합계</td>{col.map((c, j) => <td key={j}>{c}</td>)}<td>{row.reduce((a, b) => a + b, 0)}</td></tr>
        </tbody>
      </table></div>
      <div className="row"><button className="ghost" onClick={() => pick((i, j) => i !== j)}>틀린 것 고르기</button><button className="ghost" onClick={() => pick((i, j) => i === j)}>맞은 것 고르기</button>{sel.size > 0 && <button className="ghost" onClick={() => set({ cells: [] })}>선택 지우기</button>}</div>
      <p className="lead">{view.picked ? <><b>{view.picked}행</b>을 다음 위젯으로 보냅니다.</> : '칸을 누르면 그 행만 골라 다음 위젯으로 보낼 수 있어요.'}</p>
    </div>
  )
}
