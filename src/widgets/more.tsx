import { useState } from 'react'
import { ticks } from '../core/stats'
import { fmt } from '../core/table'
import type { Model } from '../ml/models'
import { epochLimit, type NeuralFit } from '../ml/neural'
import { Frame, Part } from './Frame'
import { Coefs, Guide } from './models'
import { Check, Pick, Seg, Slide, paint, useSet, useSize, type ViewProps } from './parts'

type Of<A extends Model['algo']> = Extract<Model, { algo: A }>
const pct = (v: number, d = 0) => `${(v * 100).toFixed(d)}%`

/** 이름, 막대, 값이 나란한 목록 */
const Bars = ({ list, top = Math.max(1e-12, ...list.map(x => x[1])), show = pct }: { list: [string, number, string?][]; top?: number; show?: (v: number) => string }) => (
  <ul className="corrs kscore">{list.map(([n, v, c]) => <li key={n} className="best"><div><span title={n}>{n}</span><i><u style={{ width: `${(v / top) * 100}%`, background: c }} /></i><b>{show(v)}</b></div></li>)}</ul>
)

export function ForestView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const m = view?.model as (Omit<Of<'forest'>, 'roots'> & { trees: number }) | undefined
  const p = m?.encoder.names.length ?? 20
  return (
    <Frame side={<Part title="옵션">
      <Slide label="나무 수" value={s.trees} min={1} max={300} onChange={trees => set({ trees })} show={v => `${v}그루`} help="많을수록 답이 안정되지만 오래 걸립니다." />
      <Slide label="나무의 최대 깊이" value={s.maxDepth} min={1} max={30} onChange={maxDepth => set({ maxDepth })} show={v => (v >= 30 ? '제한 없음' : String(v))} />
      <Slide label="잎에 남길 최소 행 수" value={s.minLeaf} min={1} max={30} onChange={minLeaf => set({ minLeaf })} />
      <Slide label="갈림길마다 살펴볼 특성 수" value={Math.min(s.mtry, p)} min={0} max={p} onChange={mtry => set({ mtry })} show={v => (v ? `${v}개` : m ? `자동 (${m.mtry}개)` : '자동')} help="적을수록 나무들이 서로 달라집니다." />
    </Part>}>
      <Guide view={view}>행과 특성을 조금씩 다르게 뽑아 결정 트리를 여러 그루 키우고, 모두의 의견을 모아 답합니다.</Guide>
      {m && <>
        {m.oob !== null && <p className="figure"><b>{m.target.kind === 'cat' ? pct(m.oob, 1) : m.oob.toFixed(3)}</b><span>안 뽑힌 행으로 매긴 {m.target.kind === 'cat' ? '정확도' : 'R²'}</span></p>}
        <p className="lead"><b>특성 중요도</b> · 답을 가르는 데 이바지한 몫입니다.</p>
        <Bars list={m.importance.slice(0, 20).map(x => [x.name, x.share])} />
      </>}
    </Frame>
  )
}

export function SvmView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const m = view?.model as Of<'svm'> | undefined
  const total = m?.supports.reduce((a, b) => a + b, 0) ?? 0
  return (
    <Frame side={<Part title="옵션">
      <Seg label="경계의 모양" value={s.kernel} options={[['linear', '직선'], ['poly', '다항식'], ['rbf', '부드러운 곡선 (RBF)']]} onChange={kernel => set({ kernel })} />
      {s.kernel === 'poly' && <Slide label="차수" value={s.degree} min={2} max={6} onChange={degree => set({ degree })} />}
      <Slide label="틀린 행에 줄 벌점(C)" value={s.C} min={0.01} max={1000} log onChange={C => set({ C })} help="클수록 학습 데이터를 안 틀리려고 길을 좁힙니다." />
      {s.kernel !== 'linear' && <>
        <Check label="한 행이 미치는 범위(감마) 자동으로 정하기" on={!s.gamma} set={auto => set({ gamma: auto ? 0 : +(m?.kernel.gamma ?? 0.1).toPrecision(2) })} />
        {s.gamma > 0 && <Slide label="감마" value={s.gamma} min={0.001} max={10} log onChange={gamma => set({ gamma })} help="클수록 가까운 행만 보아 경계가 구불구불해집니다." />}
      </>}
      {(!m || m.target.kind === 'num') && <Slide label="봐주는 오차 (숫자를 맞힐 때)" value={s.eps} min={0} max={1} step={0.05} onChange={eps => set({ eps })} help="목표의 표준편차를 1로 보았을 때, 이만큼 빗나간 것은 틀렸다고 보지 않습니다." />}
    </Part>}>
      <Guide view={view}>서로 다른 무리 사이에 가장 넓은 길을 내고, 길의 어느 쪽인지로 답합니다.</Guide>
      {m && <>
        <p className="figure"><b>{total.toLocaleString()}</b><span>서포트 벡터 · {m.used.toLocaleString()}행의 {pct(total / m.used)}</span></p>
        <p className="lead">길의 가장자리에 있어서 경계를 정하는 데 쓰인 행입니다. 나머지 행은 없어도 경계가 같아요.{m.used < m.trainedOn && ` 행이 많아 ${m.used.toLocaleString()}행만 뽑아 학습했어요.`}</p>
        {m.target.kind === 'cat' && <Bars list={m.target.cats.map((c, k) => [c, m.supports[k], paint(k)])} show={v => v.toLocaleString()} />}
      </>}
    </Frame>
  )
}

export function BayesView({ view }: ViewProps) {
  const m = view?.model as Of<'bayes'> | undefined
  const [pick, setPick] = useState('')
  const f = m && (m.features.find(x => x.name === pick) ?? m.features[0])
  return (
    <Frame side={m && f && <Part title="옵션">
        <Pick label="살펴볼 특성" value={f.name} options={m.features.map(x => x.name)} onChange={setPick} />
    </Part>}>
      <Guide view={view}>범주마다 이런 값이 나올 확률을 특성별로 구해 모두 곱하고, 가장 큰 범주를 고릅니다.</Guide>
      <p className="note formula">P(범주 | 특성들) ∝ P(범주) × P(특성 1 | 범주) × P(특성 2 | 범주) × …</p>
      {m && f && <>
        <p className="lead"><b>P(범주)</b> · 특성을 보기 전의 확률</p>
        <Bars list={m.target.cats.map((c, k) => [c, m.prior[k], paint(k)])} top={1} show={v => pct(v, 1)} />
        <p className="lead"><b>{f.name}</b>의 범주별 확률</p>
        {f.kind === 'num' ? <Bells cats={m.target.cats} by={f.by} name={f.name} /> : (
          <div className="xs"><table className="centers">
            <thead><tr><th>P({f.name} | 범주)</th>{f.values.map(v => <th key={v}>{v}</th>)}</tr></thead>
            <tbody>{m.target.cats.map((c, k) => <tr key={c}><th><i style={{ background: paint(k) }} />{c}</th>{f.by[k].map((v, j) => <td key={j}>{pct(v, 1)}</td>)}</tr>)}</tbody>
          </table></div>
        )}
        <p className="lead">{f.kind === 'num' ? '숫자는 범주마다 정규분포를 따른다고 봅니다. 봉우리가 서로 떨어져 있을수록 범주를 잘 가르는 특성이에요.' : '한 번도 못 본 값 때문에 확률이 0이 되지 않도록 모든 값을 한 번씩 더 본 것으로 셉니다.'}</p>
      </>}
      <p className="note">특성끼리 서로 영향을 주지 않는다고 가정해서 ‘나이브(순진한)’라는 이름이 붙었어요. 그래서 확률은 실제보다 0이나 1에 치우치기 쉽습니다.</p>
    </Frame>
  )
}

function Bells({ cats, by, name }: { cats: string[]; by: number[][]; name: string }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const H = 150, B = 26
  const g = by.map(([m, v]) => ({ m, s: Math.sqrt(v) }))
  const lo = Math.min(...g.map(x => x.m - 3 * x.s)), hi = Math.max(...g.map(x => x.m + 3 * x.s))
  const pdf = (x: number, q: { m: number; s: number }) => Math.exp(-((x - q.m) ** 2) / (2 * q.s ** 2)) / (q.s * Math.sqrt(2 * Math.PI))
  // 아주 뾰족한 봉우리 하나가 나머지를 눌러 버리지 않게 한다.
  const tall = g.map(q => pdf(q.m, q)).sort((a, b) => b - a)
  const top = Math.min(tall[0], 4 * tall[tall.length - 1])
  const X = (x: number) => 8 + ((x - lo) / (hi - lo || 1)) * (w - 16)
  const Y = (v: number) => H - B - Math.min(1.03, v / top) * (H - B - 10)
  const N = 160
  return (
    <div className="bells" ref={ref}>
      {w > 0 && <svg width={w} height={H} role="img" aria-label={`${name}의 범주별 정규분포`}>
        {ticks(lo, hi, 6).map(t => <g key={t}><line x1={X(t)} x2={X(t)} y1={6} y2={H - B} /><text x={X(t)} y={H - 8} textAnchor="middle">{fmt(t, 4)}</text></g>)}
        {g.map((q, k) => {
          const d = Array.from({ length: N + 1 }, (_, i) => { const x = lo + ((hi - lo) * i) / N; return `${X(x).toFixed(1)} ${Y(pdf(x, q)).toFixed(1)}` }).join('L')
          return <g key={k}><title>{`${cats[k]}: 평균 ${fmt(q.m)}, 표준편차 ${fmt(q.s)}`}</title><path d={`M${X(lo)} ${H - B}L${d}L${X(hi)} ${H - B}Z`} fill={paint(k)} opacity=".16" /><path d={`M${d}`} fill="none" stroke={paint(k)} strokeWidth="2.5" /></g>
        })}
      </svg>}
      <ul className="legend">{g.map((q, k) => <li key={k}><i style={{ background: paint(k) }} />{cats[k]}<small>평균 {fmt(q.m, 3)} · 표준편차 {fmt(q.s, 3)}</small></li>)}</ul>
    </div>
  )
}

export function NeuralView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const m = view?.model as Of<'neural'> | undefined
  const limit = m ? epochLimit(s.epochs, m.trainedOn) : s.epochs
  return (
    <Frame side={<><Part title="옵션">
      <Seg label="숨은 층" value={String(s.layers)} options={[['1', '1층'], ['2', '2층'], ['3', '3층']]} onChange={v => set({ layers: +v })} />
      <Slide label="층마다 둘 뉴런 수" value={s.units} min={1} max={32} onChange={units => set({ units })} help="많을수록 복잡한 관계를 배우지만, 학습 데이터를 외워 버릴 수 있어요." />
      <Slide label="학습 횟수" value={s.epochs} min={10} max={500} step={10} onChange={epochs => set({ epochs })} show={v => `최대 ${v}번`} help="데이터 전체를 되풀이해 보는 횟수입니다. 더 나아지지 않으면 일찍 멈춥니다." />
    </Part><Part title="자세한 설정" more>
        <Seg label="뉴런을 켜는 방법(활성화 함수)" value={s.act} options={[['relu', 'ReLU'], ['tanh', 'tanh'], ['logistic', '시그모이드']]} onChange={act => set({ act })} />
        <Slide label="규제의 세기" value={s.alpha} min={0.0001} max={100} log onChange={alpha => set({ alpha })} help="클수록 무게를 작게 눌러 단순한 모델이 됩니다." />
    </Part></>}>
      <Guide view={view}>입력에 무게를 곱해 더하는 뉴런을 층층이 잇고, 틀린 만큼 무게를 조금씩 고쳐 가며 배웁니다.</Guide>
      {m && <>
        <Network m={m} names={m.encoder.names} outs={m.target.kind === 'cat' ? m.target.cats : [m.target.name]} />
        <LossCurve loss={m.loss} />
        {limit < s.epochs && m.loss.length === limit && <p className="note">행이 많아 오래 걸리지 않도록 {limit}번만 학습했어요.</p>}
      </>}
    </Frame>
  )
}

/** 뉴런과 무게. 굵을수록 무게가 크고, 파랑은 더하기, 빨강은 빼기다. */
function Network({ m, names, outs }: { m: NeuralFit; names: string[]; outs: string[] }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const MAX = 10
  const shown = m.sizes.map(n => Math.min(n, MAX))
  const H = Math.max(...shown) * 21 + 22
  const over = m.sizes.some(n => n > MAX) ? 14 : 0
  const side = Math.min(112, w * 0.26)
  const x = (l: number) => side + (l / (m.sizes.length - 1)) * (w - 2 * side)
  const y = (l: number, i: number) => 11 + (H - 22) * ((i + 0.5) / shown[l])
  const cut = (t: string) => { const n = Math.floor(side / 11); return t.length > n ? t.slice(0, n - 1) + '…' : t }
  return (
    <div className="net" ref={ref}>
      {w > 0 && <svg width={w} height={H + over} role="img" aria-label={`뉴런 ${m.sizes.join('-')}개로 이어진 신경망`}>
        {m.W.map((W, l) => {
          const top = W.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9), q = m.sizes[l] + 1
          return Array.from({ length: shown[l + 1] }, (_, b) => Array.from({ length: shown[l] }, (_, a) => {
            const v = W[b * q + 1 + a], r = Math.abs(v) / top
            return r > 0.04 && <line key={`${l} ${a} ${b}`} x1={x(l)} y1={y(l, a)} x2={x(l + 1)} y2={y(l + 1, b)} stroke={v > 0 ? '#2e86de' : '#dd5a4a'} strokeWidth={0.4 + 3 * r} opacity={0.15 + 0.65 * r}><title>무게 {v.toFixed(2)}</title></line>
          }))
        })}
        {m.sizes.map((n, l) => <g key={l}>
          {Array.from({ length: shown[l] }, (_, i) => <circle key={i} cx={x(l)} cy={y(l, i)} r="6.5" fill={l === m.sizes.length - 1 && outs.length > 1 ? paint(i) : l ? '#7a5bd0' : '#fff'} stroke={l ? '#fff' : '#7a5bd0'} strokeWidth="2" />)}
          {n > MAX && <text x={x(l)} y={H + 8} textAnchor="middle" className="more">외 {n - MAX}개</text>}
        </g>)}
        {names.slice(0, MAX).map((t, i) => <text key={t} x={side - 13} y={y(0, i) + 4} textAnchor="end"><title>{t}</title>{cut(t)}</text>)}
        {outs.slice(0, MAX).map((t, i) => <text key={t} x={w - side + 13} y={y(m.sizes.length - 1, i) + 4}><title>{t}</title>{cut(t)}</text>)}
      </svg>}
      <p className="lead">선이 굵을수록 영향이 커요. <b className="plus">파랑</b>은 더하고 <b className="minus">빨강</b>은 뺍니다.</p>
    </div>
  )
}

function LossCurve({ loss }: { loss: number[] }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const H = 92
  const top = Math.max(...loss) || 1, n = loss.length
  const X = (i: number) => 4 + (i / Math.max(1, n - 1)) * (w - 8), Y = (v: number) => H - 5 - (v / top) * (H - 12)
  return (
    <div className="net loss" ref={ref}>
      <p className="lead"><b>틀린 정도(손실)</b> · {n}번 학습하며 {fmt(loss[0], 2)}에서 {fmt(loss[n - 1], 2)}로</p>
      {w > 0 && <svg width={w} height={H} role="img" aria-label="학습할수록 줄어드는 손실"><line x1="0" x2={w} y1={H - 4} y2={H - 4} /><path d={`M${loss.map((v, i) => `${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('L')}`} /></svg>}
    </div>
  )
}

export function PcaView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const [at, setAt] = useState(0)
  const p: number = view.names.length, k: number = view.k
  const i = Math.min(at, p - 1)
  const kept = view.ratio.slice(0, k).reduce((a: number, b: number) => a + b, 0)
  return (
    <Frame side={<Part title="옵션">
      <Slide label="남길 주성분 수" value={k} min={1} max={p} onChange={k => set({ k })} show={v => `${v}개`} />
      <Check label="열마다 값의 크기 맞추기" on={s.scale} set={scale => set({ scale })} />
      <Pick label="살펴볼 주성분" value={String(i)} options={view.ratio.slice(0, 15).map((_: number, j: number) => [String(j), `주성분 ${j + 1}`])} onChange={v => setAt(+v)} />
    </Part>}>
      <p className="note">함께 변하는 열들을 묶어, 데이터가 가장 넓게 퍼진 방향부터 새 축(주성분)을 만듭니다. 뒤에 <b>산점도</b>를 이으면 여러 열을 그림 하나로 볼 수 있어요.</p>
      <p className="figure"><b>{pct(kept, 1)}</b><span>{p}개 열의 정보(분산) 가운데 남은 양</span></p>
      <ul className="corrs kscore">{view.ratio.slice(0, 15).map((v: number, j: number) => <li key={j} className={j < k ? 'best' : ''}><div><span>주성분 {j + 1}</span><i><u style={{ width: pct(v, 1) }} /></i><b>{pct(v, 1)}</b></div></li>)}</ul>
      <p className="lead"><b>주성분 {i + 1}</b>은 무엇으로 만들었을까요?</p>
      <Coefs unit={`막대가 길수록 주성분 ${i + 1}에 많이 들어간 열입니다. 방향이 반대면 하나가 커질 때 다른 하나는 작아져요.`} list={view.names.map((n: string, j: number) => [n, view.loadings[i][j]])} />
      {view.skipped.length > 0 && <p className="note">숫자가 아니거나 값이 모두 같은 열은 뺐어요: {view.skipped.join(', ')}</p>}
    </Frame>
  )
}
