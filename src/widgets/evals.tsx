import { useMemo, useState } from 'react'
import { partly, type Columns, type Cover } from '../ml/cover'
import { numCol, type Column, type Table } from '../core/table'
import { Check, paint, Pick, Seg, Slide, useSet, type ViewProps } from './parts'
import { Frame, Part } from './Frame'
import { CoverNote, ColumnNote } from './notice'
import { Grid, wide, type Drawn } from './Grid'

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
type Run = { name: string; by?: Record<string, number>[]; scores: Record<string, number> | null; error?: string; columns?: Columns }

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
      {runs.filter(r => r.error && !r.columns).map(r => <p key={r.name} className="alert">{r.name}: {r.error}</p>)}
    </div>
  )
}

export function TestView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const cls: number = view?.target.cats?.indexOf(s.cls) ?? -1
  return (
    <Frame side={<Part title="옵션">
      <Seg label="시험 방법" value={s.scheme} options={[['cv', '교차 검증'], ['loo', '하나씩 빼기'], ['split', '무작위 분할'], ['test', '시험 데이터'], ['train', '학습 데이터 그대로']]} onChange={scheme => set({ scheme })} />
      {s.scheme === 'cv' && <Slide label="묶음 수" value={s.folds} min={2} max={20} onChange={folds => set({ folds })} help={`데이터를 ${s.folds}묶음으로 나누고, 번갈아 한 묶음씩 시험을 봅니다.`} />}
      {s.scheme === 'split' && <Slide label="학습에 쓸 비율" value={s.trainPct} min={10} max={95} step={5} onChange={trainPct => set({ trainPct })} show={v => `${v}%`} />}
      {s.scheme === 'split' && <Slide label="되풀이할 횟수" value={s.repeats} min={1} max={20} onChange={repeats => set({ repeats })} help="나누기를 여러 번 새로 해서 운에 따른 차이를 줄입니다." />}
      {(s.scheme === 'cv' || s.scheme === 'split') && (!view || view.target.kind === 'cat') && <Check label="나눌 때 목표의 비율 유지하기" on={s.stratify} set={stratify => set({ stratify })} />}
      {view?.target.kind === 'cat' && view.runs.some((r: Run) => !r.error) && <Pick label="점수를 볼 범주" value={cls < 0 ? '' : s.cls} none="전체 (범주별 평균)" options={view.target.cats} onChange={cls => set({ cls })} />}
    </Part>}>
      {s.scheme === 'loo' && <p className="note">한 행만 빼고 학습한 뒤 그 행을 맞히는 일을 행마다 되풀이합니다. 데이터가 적을 때 좋지만 오래 걸려요.</p>}
      {s.scheme === 'train' && <p className="note">이미 답을 본 데이터로 시험을 보는 셈이라 점수가 실제보다 높게 나옵니다.</p>}
      {s.scheme === 'test' && !view && <p className="note">시험용 데이터를 이 위젯에 한 번 더 이으면 됩니다.</p>}
      {view && <CoverNote id={id} cover={view.cover} held={view.held} what={s.scheme === 'test' ? '시험 데이터' : '데이터'} />}
      {view && <ColumnNote id={id} stopped={view.runs.filter((r: Run) => r.columns)} filled={view.filled} />}
      {view ? view.runs.some((r: Run) => !r.error) && <><Scores runs={cls < 0 ? view.runs : view.runs.map((r: Run) => ({ ...r, scores: r.by?.[cls] ?? null }))} kind={view.target.kind} /><p className="lead">목표 "{view.target.name}" · {view.cover.used.toLocaleString()}행으로 평가</p></>
        : <p className="note">데이터와 모델 위젯을 하나 이상 이어 주세요. 모델을 여러 개 이으면 나란히 비교합니다.</p>}
    </Frame>
  )
}

type Pred = { name: string; cats: string[]; cols: string[]; error: Float64Array | null }
const short = (v: number) => v.toFixed(3).replace(/\.?0+$/, '').replace(/^-0$/, '0')

/** 모델마다 한 칸에 범주별 확률과 답을 모은다. 옆에는 오차, 그 옆에는 실제 답을 둔다. */
function predictionTable(t: Table, preds: Pred[]) {
  const by = new Map(t.cols.map(c => [c.name, c]))
  const mine = new Set(preds.flatMap(p => p.cols))
  const drawn = new Map<string, Drawn>()
  const cols: Column[] = []
  for (const p of preds) {
    const answer = by.get(p.cols[0])!
    const proba = p.cols.slice(1).map(n => by.get(n)!)
    // 범주가 많으면 숫자를 다 늘어놓지 않고 답의 확률만 적는다. 막대와 설명에는 모두 나온다.
    const all = proba.length <= 4
    const longest = Math.min(150, Math.max(...p.cats.map(wide), 0))
    cols.push({ ...answer, role: 'feature' })
    drawn.set(answer.name, {
      title: p.name, cls: proba.length ? 'pred' : 'pred plain',
      width: Math.max(wide(p.name) + 34, proba.length ? (all ? proba.length * 40 : 40) + 34 + longest : 84),
      cell: i => {
        const k = answer.num[i]
        if (!proba.length) return short(k)
        return <div title={p.cats.map((c, j) => `${c} ${(proba[j].num[i] * 100).toFixed(1)}%`).join('\n')}>
          <s>{all ? proba.map(c => c.num[i].toFixed(2)).join(' : ') : proba[k].num[i].toFixed(2)}</s> → <b>{p.cats[k]}</b>
          <u>{proba.map((c, j) => <i key={j} style={{ width: `${c.num[i] * 100}%`, background: paint(j) }} />)}</u>
        </div>
      },
    })
    const error = p.error
    if (!error) continue
    const name = `${p.name} 오차`
    const top = error.reduce((m, v) => Math.max(m, Math.abs(v) || 0), 0) || 1
    cols.push(numCol(name, error))
    drawn.set(name, {
      title: '오차', cls: 'miss', width: 68,
      // 가장 그럴듯한 범주가 정답이 아니면 붉게 적는다.
      cell: i => Number.isNaN(error[i]) ? '–' : <div className={proba.length && Math.abs(1 - error[i] - proba[answer.num[i]].num[i]) > 1e-9 ? 'bad' : ''}>{proba.length ? error[i].toFixed(3) : short(error[i])}<u><i style={{ width: `${(Math.abs(error[i]) / (proba.length ? 1 : top)) * 100}%` }} /></u></div>,
    })
  }
  cols.push(...t.cols.filter(c => c.role === 'target'), ...t.cols.filter(c => !mine.has(c.name) && c.role !== 'target'))
  return { table: { ...t, cols }, drawn }
}

export function PredictView({ id, view }: ViewProps) {
  const { table, drawn } = useMemo(() => (view.table ? predictionTable(view.table, view.preds) : { table: null, drawn: undefined }), [view])
  // 정답이 하나도 없는 새 데이터라면 채점 이야기를 꺼내지 않는다.
  const cover: Cover | undefined = view.scores.find((r: { cover?: Cover }) => r.cover && r.cover.blank < r.cover.total)?.cover
  const scored = view.scores.filter((r: Run) => r.scores)
  const kinds: string[][] = [...new Map<string, string[]>(view.preds.filter((p: Pred) => p.cats.length).map((p: Pred) => [p.cats.join('\n'), p.cats])).values()]
  return (
    <Frame flush>
      {(view.stopped.length > 0 || view.filled.length > 0 || view.strange.length > 0 || (cover && cover.used < cover.total)) && <div className="asks">
        <ColumnNote id={id} stopped={view.stopped} filled={view.filled} />
        {view.strange.map((x: { col: string; values: string[]; rows: number }) => <div className="ask mild" key={x.col}><div><p><b>{x.col}</b>의 {x.values.slice(0, 5).join(', ')}{x.values.length > 5 ? ` 등 ${x.values.length}가지` : ''}({x.rows.toLocaleString()}행)는 학습할 때 없던 값이라 가장 흔한 값으로 보고 예측했어요.</p></div></div>)}
        {cover && <CoverNote id={id} cover={cover} held={!scored.length} what="예측한 데이터" />}
      </div>}
      {scored.length > 0 && <div className="pad"><Scores runs={scored.filter((r: { kind: string }) => r.kind === scored[0].kind)} kind={scored[0].kind} /><p className="lead">학습에 쓴 데이터를 그대로 예측하면 점수가 실제보다 높게 나와요.</p></div>}
      {kinds.map(cats => <ul className="legend order" key={cats.join()}><li>확률 순서</li>{cats.map((c, k) => <li key={c}><i style={{ background: paint(k) }} />{c}</li>)}</ul>)}
      {table && <Grid t={table} drawn={drawn} />}
    </Frame>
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
    <Frame side={<><Part title="옵션">
        <Pick label="모델" value={String(Math.min(s.run, view.names.length - 1))} options={view.names.map((n: string, i: number) => [String(i), n])} onChange={v => set({ run: +v })} />
        <Seg label="표시" value={show} options={[['n', '개수'], ['r', '실제 가운데 비율'], ['c', '예측 가운데 비율']]} onChange={setShow} />
      </Part><Part title="행 고르기">
        <button className="ghost" onClick={() => pick((i, j) => i !== j)}>틀린 것 고르기</button><button className="ghost" onClick={() => pick((i, j) => i === j)}>맞은 것 고르기</button>{sel.size > 0 && <button className="ghost" onClick={() => set({ cells: [] })}>선택 지우기</button>}
      </Part></>}>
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
      <p className="lead">{view.picked ? <><b>{view.picked}행</b>을 다음 위젯으로 보냅니다.</> : '칸을 누르면 그 행만 골라 다음 위젯으로 보낼 수 있어요.'}</p>
      {view.cover.used < view.cover.total && <p className="note"><b>{partly(view.cover).slice(3)}</b>만 평가한 결과입니다. 빠진 까닭은 모델 평가 위젯에서 볼 수 있어요.</p>}
    </Frame>
  )
}
