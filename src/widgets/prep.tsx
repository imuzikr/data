import { roll } from '../engine/widgets'
import { useEffect, useState, type ReactNode } from 'react'
import { Dices, Plus, X } from 'lucide-react'
import { fmt, josa, type Column } from '../core/table'
import { ROW, type Pair } from '../core/ops'
import { Frame, Part } from './Frame'
import { Grid } from './Grid'
import { Check, Pick, Seg, Slide, paint, useSet, type ViewProps } from './parts'

/** 숫자를 지우고 다시 쓰는 동안에는 기다렸다가, 쓸 수 있는 값일 때만 반영한다. */
export function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const [v, setV] = useState(String(value))
  useEffect(() => setV(String(value)), [value])
  return (
    <label className="field num-in"><span>{label}</span>
      <input type="number" value={v} min={min} max={max} onChange={e => { setV(e.target.value); const x = Math.round(+e.target.value); if (e.target.value !== '' && x >= min && x <= max) onChange(x) }} onBlur={() => setV(String(value))} />
    </label>
  )
}

const WAYS: [string, string, string][] = [
  ['pct', '비율로 뽑기', '전체 가운데 정한 비율만큼'],
  ['size', '개수로 뽑기', '정한 행 수만큼'],
  ['cv', '교차 검증 묶음', '여러 묶음으로 나눠 하나를 빼기'],
  ['boot', '부트스트랩', '뽑은 행을 다시 넣으며 전체 수만큼'],
]
function Choices({ label, value, list, onChange, children }: { label: string; value: string; list: [string, string, string][]; onChange: (v: string) => void; children?: (v: string) => ReactNode }) {
  return (
    <div className="choices" role="radiogroup" aria-label={label}>
      {list.map(([v, name, about]) => (
        <div key={v} className={v === value ? 'on' : ''}>
          <button role="radio" aria-checked={v === value} onClick={() => onChange(v)}><i /><b>{name}</b><small>{about}</small></button>
          {v === value && children?.(v)}
        </div>
      ))}
    </div>
  )
}

export function SamplerView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const again = s.mode === 'boot' || (s.mode === 'size' && s.replace)
  return (
    <Frame side={<Part title="뽑는 방법">
      <Choices label="뽑는 방법" value={s.mode} list={WAYS} onChange={mode => set({ mode })}>{v => (
        v === 'pct' ? <div className="sub"><Slide label="뽑을 비율" value={s.pct} min={5} max={95} step={5} onChange={pct => set({ pct })} show={x => `${x}%`} /></div>
          : v === 'size' ? <div className="sub"><Num label="뽑을 행 수" value={s.size} min={1} max={1_000_000} onChange={size => set({ size })} />
            <Check label="뽑은 행을 다시 넣기 (같은 행이 또 뽑힐 수 있음)" on={s.replace} set={replace => set({ replace })} />
            {!s.replace && s.size > view.n && <p className="note">데이터가 {view.n.toLocaleString()}행뿐이라 모두 뽑았어요.</p>}</div>
            : v === 'cv' ? <div className="sub two"><Num label="묶음 수" value={s.folds} min={2} max={50} onChange={folds => set({ folds, unused: Math.min(s.unused, folds) })} /><Num label="빼 둘 묶음 번호" value={s.unused} min={1} max={s.folds} onChange={unused => set({ unused })} /></div>
              : null
      )}</Choices>
        <Check label="항상 같은 결과로 뽑기" on={s.fixed} set={fixed => set({ fixed, seed: fixed ? 42 : roll() })} />
        <Check label={view.target ? `목표 "${view.target}"의 비율 유지하기` : '목표의 비율 유지하기 (목표가 범주일 때)'} on={s.stratify && !again && !!view.target} off={again || !view.target} set={stratify => set({ stratify })} />
      {!s.fixed && <button className="cta wide" onClick={() => set({ seed: roll() })}><Dices size={18} />다시 뽑기</button>}
    </Part>}>
      <div className="split" aria-hidden="true"><i style={{ flexGrow: view.pick }} /><i style={{ flexGrow: view.rest }} /></div>
      <p className="lead">뽑은 데이터 <b>{view.pick.toLocaleString()}행</b>, 나머지 데이터 <b>{view.rest.toLocaleString()}행</b>. 연결선의 이름표를 누르면 어느 쪽을 보낼지 바꿀 수 있어요.</p>
      {view.table.n > 0 && <Grid t={view.table} />}
    </Frame>
  )
}

/** 분홍이 데이터, 옅은 분홍이 추가 데이터 */
const art = (d: [number, number, number, number, number][]) => <svg width="40" height="34" viewBox="0 0 40 34" aria-hidden="true">{d.map(([x, y, w, h, o], i) => <rect key={i} x={x} y={y} width={w} height={h} rx="3" fill="var(--c)" opacity={o} />)}</svg>
const WAY: [string, string, string, ReactNode][] = [
  ['side', '옆으로 붙이기', '같은 행끼리 짝지어 열을 늘려요 (Merge)', art([[2, 4, 17, 26, 1], [21, 4, 17, 26, .4]])],
  ['stack', '아래로 이어 붙이기', '같은 열끼리 맞춰 행을 늘려요 (Concatenate)', art([[6, 2, 28, 14, 1], [6, 18, 28, 14, .4]])],
]
const MERGE: [string, string, string][] = [
  ['left', '추가 데이터의 열 붙이기', '데이터의 행은 그대로 두고, 맞는 값을 옆에 붙입니다'],
  ['inner', '양쪽에 다 있는 행만 남기기', '짝이 없는 행은 뺍니다'],
  ['outer', '모든 행 남기기', '짝이 없는 행도 남기고 빈칸으로 둡니다'],
]
export function MergeView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const pairs: Pair[] = view.pairs
  const put = (i: number, k: 0 | 1, v: string) => set({ on: pairs.map((p, j) => (j === i ? (k ? [p[0], v] : [v, p[1]]) : p)) })
  const list = (k: 0 | 1, now: string): [string, string][] => [[ROW, '행 번호'], ...(now && !view.names[k].includes(now) ? [[now, `${now} (없음)`] as [string, string]] : []), ...view.names[k].map((n: string) => [n, n] as [string, string])]
  const way = <div className="ways" role="group" aria-label="합치는 방향">{WAY.map(([v, name, about, art]) => (
    <button key={v} aria-pressed={s.way === v} onClick={() => set({ way: v })}>{art}<span><b>{name}</b><small>{about}</small></span></button>
  ))}</div>
  if (s.way === 'stack') return (
    <Frame side={<Part title="옵션">
      {way}
      <Seg label="남길 열" value={s.columns} options={[['all', '모든 열'], ['both', '모두에 다 있는 열만']]} onChange={columns => set({ columns })} />
      <Check label="어느 데이터에서 왔는지 ‘출처’ 열 더하기" on={s.source} set={source => set({ source })} />
    </Part>}>
      {view.problem ? <p className="alert">{view.problem}</p> : view.sizes && <>
        <p className="lead">{view.sizes.map((n: number) => `${n.toLocaleString()}행`).join(' + ')} = <b>{view.table.n.toLocaleString()}행</b>. 연결선을 더 이으면 세 개 이상도 쌓을 수 있어요.</p>
        {view.partial.length > 0 && <p className="note">이름이 같은 열끼리 맞췄어요. 한쪽에만 있는 열은 {s.columns === 'all' ? '빈칸을 두고 남겼어요' : '뺐어요'}: {view.partial.join(', ')}</p>}
        {view.changed.length > 0 && <p className="note">데이터마다 종류(숫자, 범주, 글자)가 달라서 글자로 맞춘 열이 있어요: {view.changed.join(', ')}</p>}
        <Grid t={view.table} />
      </>}
    </Frame>
  )
  return (
    <Frame side={<Part title="옵션">
      {way}
      <Choices label="합치는 방법" value={s.mode} list={MERGE} onChange={mode => set({ mode })} />
      <div className="field"><span>짝을 맞출 기준</span>
        <ul className="pairs">{pairs.map((p, i) => (
          <li key={i}>
            <select aria-label="데이터의 열" value={p[0]} onChange={e => put(i, 0, e.target.value)}>{list(0, p[0]).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            <span>=</span>
            <select aria-label="추가 데이터의 열" value={p[1]} onChange={e => put(i, 1, e.target.value)}>{list(1, p[1]).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            <button aria-label="기준 지우기" disabled={pairs.length < 2} onClick={() => set({ on: pairs.filter((_, j) => j !== i) })}><X size={17} /></button>
          </li>
        ))}</ul>
      </div>
      <button className="ghost" onClick={() => set({ on: [...pairs, [ROW, ROW]] })}><Plus size={17} />기준 더하기</button>
    </Part>}>
      {view.extras > 1 && <p className="note">옆으로 붙이기는 추가 데이터를 하나만 써요. 먼저 이은 것만 붙였습니다.</p>}
      {view.problem ? <p className="alert">{view.problem}</p> : <>
        <p className="lead">데이터 {view.left.toLocaleString()}행 가운데 <b>{view.matched.toLocaleString()}행</b>이 짝을 찾았어요.{view.added > 0 && ` 추가 데이터에만 있던 ${view.added.toLocaleString()}행도 더했어요.`}</p>
        {view.many > 0 && <p className="note">{s.mode === 'left' ? `추가 데이터에 같은 값이 여러 번 나와서 ${view.many.toLocaleString()}행은 첫 번째 짝만 붙였어요.` : `짝이 여럿인 ${view.many.toLocaleString()}행은 짝마다 한 행씩 만들었어요.`}</p>}
        {!view.matched && <p className="note">짝이 하나도 없어요. 두 데이터에서 같은 값이 들어 있는 열을 골라 주세요.</p>}
        <Grid t={view.table} />
      </>}
    </Frame>
  )
}

const FILLS: [string, string][] = [['mean', '평균'], ['median', '중앙값'], ['mode', '가장 흔한 값'], ['drop', '행 빼기'], ['keep', '그대로']]
export function ImputeView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const cols = (view.cols as Pick<Column, 'name' | 'kind' | 'role'>[]).map((c, i) => ({ ...c, ...view.info[i] })) as (Column & { missing: number; fill: string })[]
  const bad = cols.filter(c => c.missing).sort((a, b) => b.missing - a.missing)
  const name = (c: Column, m: string) => (c.kind === 'num' ? FILLS.find(f => f[0] === m)![1] : m === 'keep' || m === 'drop' ? FILLS.find(f => f[0] === m)![1] : '가장 흔한 값')
  const options = (c: Column): [string, string][] => [
    ['', c.role === 'target' || c.kind === 'text' ? '기본 (그대로)' : `기본 (${name(c, s.all)})`],
    ...(c.kind === 'num' ? [['mean', '평균'], ['median', '중앙값'], ['mode', '가장 흔한 값']] : c.kind === 'cat' ? [['mode', '가장 흔한 값']] : []) as [string, string][],
    ['value', '직접 정하기'], ['drop', '행 빼기'], ['keep', '그대로'],
  ]
  const by = (n: string, v: string) => { const o = { ...s.by }; if (v) o[n] = v; else delete o[n]; set({ by: o }) }
  return (
    <Frame side={<Part title="옵션">
      <Seg label="비어 있는 값을 어떻게 할까요?" value={s.all} options={FILLS} onChange={all => set({ all })} />
      <p>평균과 중앙값은 숫자 열에 쓰이고, 범주 열은 가장 흔한 값으로 채웁니다. 목표와 글자 열은 열마다 따로 정할 때만 바뀝니다.</p>
    </Part>}>
      {!bad.length ? <p className="lead">비어 있는 값이 없어요. 데이터가 그대로 지나갑니다.</p> : <ul className="fills">
        {bad.map(c => (
          <li key={c.name}>
            <div><b title={c.name}>{c.name}</b><small>{c.missing.toLocaleString()}개 비어 있음 ({fmt((c.missing / view.n) * 100, 2)}%){c.fill && <> → <em>{c.fill}</em></>}</small></div>
            <select aria-label={`${c.name} 처리`} value={s.by[c.name] ?? ''} onChange={e => by(c.name, e.target.value)}>{options(c).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
            {s.by[c.name] === 'value' && <input aria-label={`${c.name}에 넣을 값`} type={c.kind === 'num' ? 'number' : 'text'} step="any" placeholder="넣을 값" value={s.value[c.name] ?? ''} onChange={e => set({ value: { ...s.value, [c.name]: e.target.value } })} />}
          </li>
        ))}
      </ul>}
      <p className="lead">{view.n !== view.out && <>{(view.n - view.out).toLocaleString()}행을 빼고 <b>{view.out.toLocaleString()}행</b>을 내보냅니다. </>}{view.left > 0 ? `아직 ${view.left.toLocaleString()}칸이 비어 있어요.` : bad.length > 0 && '내보내는 데이터에는 빈칸이 없어요.'}</p>
    </Frame>
  )
}

const tone = (r: number) => (Number.isNaN(r) ? '#f4f5f7' : `color-mix(in oklab, ${r < 0 ? '#dd4f78' : '#2e86de'} ${Math.round(Math.abs(r) * 100)}%, #fff)`)
const words = (r: number) => { const a = Math.abs(r); return a < 0.1 ? '거의 관계 없음' : `${a < 0.3 ? '약한' : a < 0.7 ? '뚜렷한' : '강한'} ${r < 0 ? '반대 방향' : '같은 방향'}` }
export function CorrView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const names: string[] = view.names
  const on = (a: string, b: string) => view.pair.includes(a) && view.pair.includes(b) && a !== b
  const r = view.r[names.indexOf(view.pair[0])][names.indexOf(view.pair[1])] as number
  return (
    <Frame side={<Part title="옵션">
      <Seg label="재는 방법" value={s.method} options={[['pearson', '피어슨 (직선 관계)'], ['spearman', '스피어만 (순위)']]} onChange={method => set({ method })} />
    </Part>}>
      {names.length <= 24 && <div className="xs"><table className="heat">
        <thead><tr><td />{names.map((n, i) => <th key={n} title={n}>{i + 1}</th>)}</tr></thead>
        <tbody>{names.map((a, i) => <tr key={a}><th title={a}><span>{i + 1}</span>{a}</th>{names.map((b, j) => <td key={b}>{i === j ? <i /> :
          <button aria-pressed={on(a, b)} aria-label={`${josa(a, '과', '와')} ${b}: ${fmt(view.r[i][j], 2)}`} title={`${a}\n${b}`} className={Math.abs(view.r[i][j]) > 0.6 ? 'deep' : ''} style={{ background: tone(view.r[i][j]) }} onClick={() => set({ pair: [a, b] })}>{Number.isNaN(view.r[i][j]) ? '–' : view.r[i][j].toFixed(names.length > 10 ? 1 : 2)}</button>}</td>)}</tr>)}</tbody>
      </table></div>}
      <p className="lead"><b>{view.pair[0]}</b>, <b>{view.pair[1]}</b>: {Number.isNaN(r) ? '구할 수 없음' : `${r.toFixed(3)}, ${words(r)}`}. 산점도를 이으면 이 두 변수가 바로 그려져요.</p>
      <ul className="corrs">{view.list.map((p: { a: string; b: string; r: number }) => (
        <li key={p.a + '\n' + p.b}><button aria-pressed={on(p.a, p.b)} onClick={() => set({ pair: [p.a, p.b] })}><span>{p.a} · {p.b}</span><i><u style={{ width: `${Math.abs(p.r) * 100}%`, background: p.r < 0 ? '#dd4f78' : '#2e86de' }} /></i><b>{p.r.toFixed(3)}</b></button></li>
      ))}</ul>
      <p className="note">파랑은 함께 커지는 관계, 분홍은 한쪽이 커질 때 다른 쪽이 작아지는 관계입니다. 상관이 크다고 한쪽이 다른 쪽의 원인이라는 뜻은 아니에요.</p>
    </Frame>
  )
}

export function KMeansView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const total = view.sizes.reduce((a: number, b: number) => a + b, 0)
  const top = Math.max(0.01, ...view.scores.map((x: { silhouette: number }) => x.silhouette))
  return (
    <Frame side={<><Part title="옵션">
      <Seg label="묶음 수" value={s.auto ? 'a' : 'k'} options={[['k', '직접 정하기'], ['a', '알맞은 수 찾기']]} onChange={v => set({ auto: v === 'a' })} />
      {s.auto ? <div className="two"><Num label="가장 적게" value={s.from} min={2} max={s.to} onChange={from => set({ from })} /><Num label="가장 많게" value={s.to} min={s.from} max={15} onChange={to => set({ to })} /></div>
        : <Slide label="몇 개로 묶을까요?" value={s.k} min={2} max={15} onChange={k => set({ k })} />}
      <Check label="열마다 값의 크기 맞추기" on={s.scale} set={scale => set({ scale })} />
      </Part><Part title="자세한 설정" more>
        <Seg label="처음 중심 고르기" value={s.init} options={[['plus', '서로 멀게 (k-평균++)'], ['random', '아무 행이나']]} onChange={init => set({ init })} />
        <div className="two"><Num label="다시 해 보는 횟수" value={s.runs} min={1} max={50} onChange={runs => set({ runs })} /><Num label="최대 반복" value={s.iters} min={1} max={1000} onChange={iters => set({ iters })} /></div>
    </Part></>}>
      <ul className="corrs kscore">{view.scores.map((x: { k: number; silhouette: number; inertia: number }) => (
        <li key={x.k} className={x.k === view.k ? 'best' : ''}><div title={`묶음 안 거리 제곱합 ${fmt(x.inertia)}`}><span>{x.k}개로 묶기</span><i><u style={{ width: `${Math.max(0, x.silhouette / top) * 100}%` }} /></i><b>{x.silhouette.toFixed(3)}</b></div></li>
      ))}</ul>
      <p className="note"><b>실루엣 점수</b>는 묶음끼리 잘 떨어져 있는 정도입니다. 1에 가까울수록 또렷하고, 0에 가까우면 묶음이 겹쳐 있어요.{view.sampled && ' 행이 많아 2,000행을 뽑아 계산했어요.'}</p>
      <div className="xs"><table className="centers">
        <thead><tr><th>묶음</th><th>행 수</th>{view.names.map((n: string) => <th key={n}>{n}</th>)}</tr></thead>
        <tbody>{view.centers.map((c: number[], i: number) => <tr key={i}><th><i style={{ background: paint(i) }} />묶음 {i + 1}</th><td>{view.sizes[i].toLocaleString()} <small>({Math.round((view.sizes[i] / total) * 100)}%)</small></td>{c.map((v, j) => <td key={j}>{fmt(v, 3)}</td>)}</tr>)}</tbody>
      </table></div>
      <p className="lead">표의 숫자는 묶음마다의 평균입니다. 목표로 정한 열은 묶는 데 쓰지 않아요.</p>
    </Frame>
  )
}
