import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { fmt, type Column } from '../core/table'
import { extent } from '../core/stats'
import { badName, newSlider, readSliders, renameIn, roundUp } from '../core/sliders'
import { Sliders, usePumped } from './Sliders'
import { STATS, type ColumnStat, type Stat } from '../core/summary'
import type { CutWay } from '../core/recode'
import { Grid } from './Grid'
import { Legend, Pick, Seg, Slide, paint, useSet, type ViewProps } from './parts'
import { Num } from './prep'

const KIND = { num: '숫자', cat: '범주', text: '글자' } as const

/** 쓰는 동안에는 기다렸다가 잠깐 멈추면 반영하는 글 칸 */
function Write({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { ref?: React.Ref<HTMLInputElement> }) {
  const [v, set] = useState(value)
  const wait = useRef<{ t: number; go?: () => void }>({ t: 0 })
  useEffect(() => { if (!wait.current.go) set(value) }, [value])
  useEffect(() => () => { clearTimeout(wait.current.t); wait.current.go?.() }, [])
  return <input type="text" autoComplete="off" spellCheck={false} {...rest} value={v} onChange={e => {
    const x = e.target.value
    set(x); clearTimeout(wait.current.t)
    wait.current.go = () => { wait.current.go = undefined; onChange(x) }
    wait.current.t = window.setTimeout(() => wait.current.go?.(), 300)
  }} />
}

const HEADS: [string, string, (c: ColumnStat) => number | string][] = [
  ['name', '열', c => c.name], ['mean', '평균', c => c.mean], ['median', '중앙값', c => c.median], ['sd', '표준편차', c => c.sd], ['min', '최솟값', c => c.min], ['max', '최댓값', c => c.max],
  ['mode', '가장 흔한 값', c => c.mode], ['distinct', '서로 다른 값', c => c.distinct], ['missing', '빈칸', c => c.missing],
]
export function StatsView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const list: ColumnStat[] = view.list
  const by = HEADS.find(x => x[0] === s.sort)
  const rows = by ? [...list].sort((a, b) => {
    const x = by[2](a), y = by[2](b), no = (v: number | string) => v === '' || Number.isNaN(v)
    return +no(x) - +no(y) || (s.desc ? -1 : 1) * (typeof x === 'string' ? x.localeCompare(String(y), 'ko') : x - +y)
  }) : list
  return (
    <div className="body flush">
      {view.color && <Legend col={{ cats: view.color.cats } as any} />}
      <div className="sums"><table><thead><tr>{HEADS.map(([k, label], i) => [
        <th key={k} aria-sort={s.sort === k ? (s.desc ? 'descending' : 'ascending') : undefined}><button onClick={() => set(s.sort !== k ? { sort: k, desc: k !== 'name' } : s.desc === (k !== 'name') ? { desc: !s.desc } : { sort: '', desc: true })}>{label}{s.sort === k && (s.desc ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}</button></th>,
        i === 0 && <th key="bars">분포</th>])}</tr></thead>
        <tbody>{rows.map(c => {
          const top = Math.max(1, ...c.bars.map(b => b.reduce((a, v) => a + v, 0))), bw = 96 / Math.max(1, c.bars.length)
          const num = (v: number) => <td>{Number.isNaN(v) ? <i>·</i> : fmt(v)}</td>
          return <tr key={c.name}><th title={c.name}><b>{c.name}</b><small>{KIND[c.kind]}{c.role === 'target' ? ' · 목표' : c.role === 'meta' ? ' · 메타' : ''}</small></th>
            <td className="spark">{c.bars.length > 0 && <svg width="96" height="34" aria-hidden="true">{c.bars.map((b, i) => { let y = 34; return b.map((v, k) => { const q = (v / top) * 33; y -= q; return v > 0 && <rect key={`${i}/${k}`} x={i * bw + 0.5} y={y} width={Math.max(1, bw - 1)} height={q} fill={view.color ? (k < view.color.cats.length ? paint(k) : '#b6bcc8') : '#8fb9e8'} /> }) })}</svg>}</td>
            {num(c.mean)}{num(c.median)}{num(c.sd)}{num(c.min)}{num(c.max)}<td className="word" title={c.mode}>{c.mode || <i>·</i>}</td><td>{c.distinct.toLocaleString()}</td>
            <td className={c.missing ? 'lack' : ''}>{c.missing ? <>{c.missing.toLocaleString()} <small>{((c.missing / view.n) * 100).toFixed(c.missing / view.n < 0.1 ? 1 : 0)}%</small></> : 0}</td></tr>
        })}</tbody></table></div>
      <footer><span>{view.n.toLocaleString()}행, {list.length}열입니다. 제목을 누르면 그 값의 순서로 볼 수 있어요.</span></footer>
    </div>
  )
}

const CAT: [string, string][] = [['onehot', '범주마다 0/1 열'], ['drop', '첫 범주는 빼고 0/1 열'], ['order', '순서대로 0, 1, 2…'], ['keep', '그대로 두기'], ['remove', '열 지우기']]
const NUM: [string, string][] = [['keep', '그대로 두기'], ['std', '평균 0, 표준편차 1'], ['unit', '0에서 1 사이로']]
const SAY: Record<string, string> = { onehot: '이 범주면 1, 아니면 0인 열을 범주마다 하나씩 만듭니다.', drop: '선형 회귀처럼 열이 겹치면 곤란한 모델에 알맞습니다.', order: '상, 중, 하처럼 순서가 있는 범주에만 쓰세요.', keep: '', remove: '', std: '표준화입니다. 단위가 다른 열을 같은 눈금에서 비교하게 해 줍니다.', unit: '가장 작은 값은 0, 가장 큰 값은 1이 됩니다.' }
export function ContinuizeView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const made: { name: string; kind: 'num' | 'cat'; way: string; into: string[] }[] = view.made
  const fix = (name: string, way: string) => { const by = { ...s.by }; if (way) by[name] = way; else delete by[name]; set({ by }) }
  const has = (k: string) => made.some(m => m.kind === k)
  return (
    <div className="body">
      <div className="two fit"><Pick label="범주 열" value={s.cat} options={CAT} onChange={cat => set({ cat })} /><Pick label="숫자 열" value={s.num} options={NUM} onChange={num => set({ num })} /></div>
      {(SAY[s.cat] && has('cat') || SAY[s.num]) && <p className="note">{has('cat') && SAY[s.cat]} {SAY[s.num]}</p>}
      {!made.length && <p className="note">바꿀 특성이 없어요.</p>}
      <ul className="fills">{made.map(m => {
        const list = m.kind === 'cat' ? CAT : NUM
        return <li key={m.name}><div><b title={m.name}>{m.name}</b><small>{m.kind === 'num' ? '숫자' : '범주'}{m.way !== 'keep' && m.kind === 'cat' && m.into.length > 0 && <> → <em>{m.into.slice(0, 4).map(x => x.replace(`${m.name}=`, '')).join(', ')}{m.into.length > 4 ? ` 등 ${m.into.length}개` : ''}</em></>}</small></div>
          <select aria-label={`${m.name} 바꾸는 방법`} value={s.by[m.name] ?? ''} onChange={e => fix(m.name, e.target.value)}><option value="">위에서 정한 대로</option>{list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></li>
      })}</ul>
      <p className="lead">특성만 바꾸고 목표와 메타 열은 그대로 둡니다. 모델은 범주를 스스로 숫자로 바꾸니, 모델 앞에 꼭 둘 필요는 없어요.</p>
    </div>
  )
}

const CUT: [CutWay, string][] = [['width', '같은 너비'], ['freq', '같은 개수'], ['custom', '직접 정하기'], ['keep', '나누지 않기']]
export function DiscretizeView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const info: { name: string; role: string; way: CutWay; cuts: number[]; names: string[]; sizes: number[] }[] = view.info
  const own = (c: (typeof info)[0]) => s.by[c.name] ?? { way: c.way, k: s.k, cuts: '' }
  const fix = (c: (typeof info)[0], p: object | null) => { const by = { ...s.by }; if (p) by[c.name] = { ...own(c), ...p }; else delete by[c.name]; set({ by }) }
  return (
    <div className="body">
      <div className="controls bare"><Seg label="나누는 방법" value={s.way} options={[['freq', '같은 개수'], ['width', '같은 너비']]} onChange={way => set({ way })} />
        <Slide label="구간 수" value={s.k} min={2} max={10} show={x => `${x}개`} onChange={k => set({ k })} /></div>
      <p className="note">{s.way === 'freq' ? '구간마다 행의 수가 비슷해지도록 나눕니다.' : '가장 작은 값부터 가장 큰 값까지 같은 간격으로 나눕니다.'} 열마다 방법을 따로 정할 수도 있어요.</p>
      {!info.length && <p className="note">숫자로 된 열이 없어요.</p>}
      <ul className="cuts">{info.map(c => {
        const o = s.by[c.name], most = Math.max(1, ...c.sizes)
        return <li key={c.name}><div className="cut-top"><b title={c.name}>{c.name}{c.role === 'target' && <small> 목표</small>}</b>
          <select aria-label={`${c.name} 나누는 방법`} value={o?.way ?? (c.role === 'feature' ? '' : 'keep')} onChange={e => { const way = e.target.value; fix(c, way ? { way, ...(way === 'custom' && !o?.cuts ? { cuts: c.cuts.map(x => fmt(x, 3)).join(', ') } : {}) } : null) }}>
            {c.role === 'feature' && <option value="">위에서 정한 대로</option>}{CUT.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
          {c.way !== 'keep' && <div className="how">
            {o && (o.way === 'width' || o.way === 'freq') && <Num label="구간 수" value={o.k} min={2} max={20} onChange={k => fix(c, { k })} />}
            {o?.way === 'custom' && <label className="field"><span>나눌 값</span><Write value={o.cuts} placeholder="예: 60, 80" inputMode="text" onChange={cuts => fix(c, { cuts })} /></label>}
            <label className="field"><span>구간 이름</span><Write value={o?.names ?? ''} placeholder={{ 2: '예: 낮음, 높음', 3: '예: 하, 중, 상' }[c.cuts.length + 1] ?? '작은 쪽부터 쉼표로'} onChange={names => fix(c, { names })} /></label></div>}
          {o?.names?.trim() && c.cuts.length > 0 && o.names.split(',').map((x: string) => x.trim()).filter(Boolean).join() !== c.names.join() && <p className="warn">구간이 {c.cuts.length + 1}개예요. 이름도 서로 다르게 {c.cuts.length + 1}개를 써 주세요.</p>}
          {c.way === 'custom' && !c.cuts.length && <p className="warn">나눌 값을 숫자로 써 주세요. 여러 개면 쉼표로 나눕니다.</p>}
          {c.names.length > 0 && <ol>{c.names.map((n, i) => <li key={n}><span title={n}>{n}</span><i><u style={{ width: `${(c.sizes[i] / most) * 100}%` }} /></i><em>{c.sizes[i].toLocaleString()}행</em></li>)}</ol>}
        </li>
      })}</ul>
      <p className="lead">경계와 같은 값은 위쪽 구간에 들어갑니다.</p>
    </div>
  )
}

const Chips = ({ label, list, on, flip }: { label: string; list: [string, string][]; on: string[]; flip: (v: string) => void }) => (
  <div className="field" role="group" aria-label={label}><span>{label}</span><div className="chips">{list.map(([v, n]) => <button key={v} aria-pressed={on.includes(v)} onClick={() => flip(v)}>{n}</button>)}</div></div>
)
export function GroupByView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const cols: { name: string; kind: string }[] = view.cols, keys: string[] = view.keys, values: string[] = view.values
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const numeric = cols.filter(c => c.kind === 'num' && !keys.includes(c.name))
  return (
    <div className="body">
      <Chips label="무엇마다 묶을까요?" list={cols.map(c => [c.name, c.name])} on={keys} flip={v => { const next = flip(keys, v); if (next.length) set({ keys: next }) }} />
      {numeric.length > 0 && <Chips label="어떤 열을 계산할까요?" list={numeric.map(c => [c.name, c.name])} on={values} flip={v => { const next = flip(values, v); set({ values: numeric.filter(c => next.includes(c.name)).map(c => c.name) }) }} />}
      <Chips label="무엇을 구할까요?" list={STATS} on={s.stats} flip={v => { const next = flip(s.stats, v); if (next.length) set({ stats: next as Stat[] }) }} />
      {view.table ? <><p className="lead"><b>{keys.join(', ')}</b>{keys.length > 1 ? '의 조합' : ''}마다 한 행씩, 모두 <b>{view.table.n.toLocaleString()}행</b>이 되었어요. 막대그래프를 이으면 바로 비교할 수 있습니다.</p><Grid t={view.table} /></> : <p className="note">묶을 기준이 될 열을 하나 이상 골라 주세요.</p>}
    </div>
  )
}

const FUNCS: [string, string][] = [['+', ' + '], ['−', ' - '], ['×', ' * '], ['÷', ' / '], ['^', ' ^ '], ['( )', '('], ['제곱근', '제곱근('], ['반올림', '반올림('], ['평균', '평균('], ['만약', '만약(']]
export function FormulaView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const list: { name: string; expr: string }[] = s.list
  const cols: { name: string; kind: string }[] = view.cols
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  const last = useRef(0)
  const [seed, reseed] = useState(0)
  const fix = (i: number, p: object) => set({ list: list.map((f, j) => (j === i ? { ...f, ...p } : f)) })
  /** 마지막으로 쓰던 식의 커서 자리에 넣는다. */
  const put = (text: string) => {
    const i = Math.min(last.current, list.length - 1), el = inputs.current[i]
    if (!el) return
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a
    const next = el.value.slice(0, a) + text + el.value.slice(b)
    // 화면의 칸을 직접 고치고 입력한 것처럼 알린다. 그래야 쓰던 내용과 섞이지 않는다.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, next)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.focus()
    requestAnimationFrame(() => el.setSelectionRange(a + text.length, a + text.length))
  }
  const num = cols.filter(c => c.kind === 'num').map(c => c.name)
  const [sliders, push] = usePumped(id, readSliders(s.sliders))
  const taken = [...cols.map(c => c.name), ...list.map(f => f.name.trim()).filter(Boolean)]
  /** 식에 쓴 모르는 이름이나 예시에 쓸 슬라이더를 만든다. */
  const make = (name: string) => set({ sliders: [...sliders, newSlider(name)] })
  const line = () => { const c: Column = view.table.cols.find((c: Column) => c.name === num[0]), [lo, hi] = extent(c.num), k = roundUp((hi - lo || 1) / 20), at = (v: number) => +v.toPrecision(10); return { name: '기준', value: at(Math.round((lo + hi) / 2 / k) * k), min: at(Math.floor(lo / k) * k), max: at(Math.ceil(hi / k) * k) } }
  const samples = num.length ? [...(num.length > 1 ? [[`비율`, `[${num[0]}] / [${num[1]}]`]] : []), ['등급', `만약([${num[0]}] >= 기준, "높음", "낮음")`], ['반올림한 값', `반올림([${num[0]}])`]] : []
  return (
    <div className="body">
      <ul className="forms">{list.map((f, i) => {
        const r = view.list[i] ?? { problem: '', empty: 0, sample: '' }
        return <li key={`${seed}/${i}`}><Write aria-label="새 열 이름" className="nm" value={f.name} placeholder="새 열" onChange={name => fix(i, { name })} /><span>=</span>
          <Write aria-label="식" ref={el => { inputs.current[i] = el }} value={f.expr} placeholder="식을 쓰거나 아래 단추를 누르세요" aria-invalid={!!r.problem} onFocus={() => { last.current = i }} onChange={expr => fix(i, { expr })} />
          <button aria-label="이 식 지우기" title="지우기" onClick={() => { set({ list: list.length > 1 ? list.filter((_, j) => j !== i) : [{ name: '', expr: '' }] }); last.current = 0; reseed(seed + 1) }}><X size={17} /></button>
          {r.problem ? <p className="warn">{r.problem}{r.unknown && (badName(r.unknown, [...taken, ...sliders.map(x => x.name)]) ? '' : <button className="make" onClick={() => make(r.unknown)}>{r.unknown} 슬라이더 만들기</button>)}</p> : r.empty > 0 && <p>값이 비어 있거나 계산할 수 없는 {r.empty.toLocaleString()}행은 빈칸이 됩니다.</p>}</li>
      })}</ul>
      <button className="ghost" onClick={() => { last.current = list.length; set({ list: [...list, { name: '', expr: '' }] }) }}><Plus size={17} />식 더하기</button>
      <div className="field"><span>슬라이더</span>{!sliders.length && <small>식 속의 수를 슬라이더로 만들면, 움직이는 대로 뒤에 이은 그래프가 바로 바뀌어요.</small>}
        <Sliders list={sliders} taken={taken} onChange={(l, was) => (was ? set({ sliders: l, list: list.map(f => ({ ...f, expr: renameIn(f.expr, ...was) })) }) : push(l))} /></div>
      <div className="field"><span>{sliders.length ? '열과 슬라이더 넣기' : '열 넣기'}</span><div className="chips">{sliders.map(x => <button key={`/${x.name}`} className="var" onMouseDown={e => e.preventDefault()} onClick={() => put(x.name)}>{x.name}</button>)}{cols.map(c => <button key={c.name} onMouseDown={e => e.preventDefault()} onClick={() => put(`[${c.name}]`)}>{c.name}</button>)}</div></div>
      <div className="field"><span>기호와 함수 넣기</span><div className="chips ops">{FUNCS.map(([n, v]) => <button key={n} onMouseDown={e => e.preventDefault()} onClick={() => put(v)}>{n}</button>)}</div></div>
      {!list.some(f => f.expr.trim()) && samples.length > 0 && <div className="field"><span>이렇게 써 보세요</span><div className="tries">{samples.map(([name, expr]) => <button key={name} onClick={() => { set({ list: [{ name, expr }], ...(expr.includes('기준') && !sliders.some(x => x.name === '기준') ? { sliders: [...sliders, line()] } : {}) }); reseed(seed + 1) }}><b>{name}</b> = {expr}</button>)}</div></div>}
      {view.made > 0 && <Grid t={view.table} />}
    </div>
  )
}
