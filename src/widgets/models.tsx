import { useMemo, useState, type ReactNode } from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import { fmt } from '../core/table'
import type { Model, TreeNode } from '../ml/models'
import { Frame, Part } from './Frame'
import { Check, Pick, Seg, Slide, paint, ramp, useSet, useSize, type ViewProps } from './parts'

export const Guide = ({ view, children }: { view: any; children: ReactNode }) => (
  <p className="note">{children}{!view?.model && <> 데이터를 이으면 학습된 모델도 나옵니다. <b>모델 평가</b>에는 데이터 없이 바로 이어도 돼요.</>}</p>
)

export function TreeView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  return (
    <Frame side={<Part title="옵션">
      <Guide view={view}>스무고개처럼 질문을 이어 가며 답을 좁힙니다.</Guide>
      <Slide label="질문을 잇는 최대 깊이" value={s.maxDepth} min={1} max={20} onChange={maxDepth => set({ maxDepth })} help="깊을수록 학습 데이터에 꼭 맞지만, 새 데이터에는 약해질 수 있어요." />
      <Slide label="잎에 남길 최소 행 수" value={s.minLeaf} min={1} max={50} onChange={minLeaf => set({ minLeaf })} />
      <Slide label="더 나누지 않을 행 수" value={s.minSplit} min={2} max={50} onChange={minSplit => set({ minSplit })} show={v => `${v} 미만`} />
      <Slide label="한 범주가 이만큼이면 멈춤" value={s.majority} min={50} max={100} step={5} onChange={majority => set({ majority })} show={v => `${v}%`} />
      <p>학습한 나무의 모습은 뒤에 <b>트리 보기</b>를 이으면 볼 수 있어요.</p>
    </Part>} />
  )
}

export function KnnView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  return (
    <Frame side={<Part title="옵션">
      <Guide view={view}>가장 비슷한 이웃들의 답을 보고 맞힙니다. </Guide>
      <Slide label="이웃 수(k)" value={s.k} min={1} max={50} onChange={k => set({ k })} help="작으면 예민하게, 크면 무디게 반응합니다." />
      <Seg label="거리 재는 법" value={s.metric} options={[['euclidean', '직선 거리'], ['manhattan', '격자 거리'], ['chebyshev', '가장 큰 차이']]} onChange={metric => set({ metric })} />
      <Seg label="이웃의 영향력" value={s.weights} options={[['uniform', '모두 같게'], ['distance', '가까울수록 크게']]} onChange={weights => set({ weights })} />
      <Check label="열마다 값의 크기 맞추기" on={s.scale} set={scale => set({ scale })} />
      <p><b>열마다 값의 크기 맞추기</b>를 끄면 몸무게(g)처럼 숫자가 큰 열이 거리를 좌우합니다. 켜고 끄며 점수를 비교해 보세요.</p>
    </Part>} />
  )
}

export function Coefs({ list, unit }: { list: [string, number][]; unit: string }) {
  const top = Math.max(1e-12, ...list.map(([, v]) => Math.abs(v)))
  return <>
    <p className="lead">{unit}</p>
    <ul className="coefs">{[...list].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([n, v]) => (
      <li key={n}><span title={n}>{n}</span><div><i className={v < 0 ? 'neg' : ''} style={{ width: `${(Math.abs(v) / top) * 50}%` }} /></div><b>{Math.abs(v) < top * 1e-8 ? 0 : fmt(v, 3)}</b></li>
    ))}</ul>
  </>
}

export function LogisticView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const m = view?.model as Extract<Model, { algo: 'logistic' }> | undefined
  const [k, setK] = useState(0)
  const binary = m?.target.cats.length === 2
  const c = binary ? 1 : Math.min(k, (m?.target.cats.length ?? 1) - 1)
  return (
    <Frame side={<Part title="옵션">
      <Slide label="규제의 세기(C)" value={s.C} min={0.001} max={1000} log onChange={C => set({ C })} help="작을수록 계수를 0에 가깝게 눌러 단순한 모델이 됩니다." />
      {m && !binary && <Pick label="살펴볼 범주" value={String(c)} options={m.target.cats.map((n, i) => [String(i), n])} onChange={v => setK(+v)} />}
    </Part>}>
      <Guide view={view}>각 범주에 속할 확률을 계산해 가장 높은 쪽을 고릅니다.</Guide>
      {m && <>
        <Coefs unit={`오른쪽으로 길수록 "${m.target.cats[c]}"일 확률을 높입니다.`} list={m.encoder.names.map((n, j) => [n, m.W[c][j + 1]])} />
      </>}
    </Frame>
  )
}

export function LinearView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const m = view?.model as Extract<Model, { algo: 'linear' }> | undefined
  const reg = s.reg || (s.alpha > 0 ? 'l2' : 'none')
  return (
    <Frame side={<Part title="옵션">
      <Seg label="규제" value={reg} options={[['none', '없음'], ['l2', '릿지 (L2)'], ['l1', '라쏘 (L1)']]} onChange={r => set({ reg: r, alpha: s.alpha || 1 })} />
      {reg !== 'none' && <Slide label="규제의 세기" value={s.alpha} min={0.01} max={100} log onChange={alpha => set({ alpha })} help={reg === 'l1' ? '클수록 덜 중요한 특성의 계수를 아예 0으로 만듭니다.' : '클수록 모든 계수를 고르게 줄입니다.'} />}
    </Part>}>
      <Guide view={view}>특성마다 정해진 만큼 더하거나 빼서 숫자를 예측합니다.</Guide>
      {m && <>
        <p className="figure"><b>{m.r2.toFixed(3)}</b><span>학습 데이터에서의 R²</span></p>
        <Coefs unit={`특성이 1 커질 때 "${m.target.name}"의 변화량입니다. 단위가 다르면 길이를 바로 비교할 수 없어요.`} list={m.encoder.names.map((n, j) => [n, m.coef[j]])} />
        <p className="lead">절편 {fmt(m.intercept)}</p>
      </>}
    </Frame>
  )
}

const NW = 148, NH = 74, GX = 18, GY = 58

export function TreeViewer({ view }: ViewProps) {
  const m = view.model as Extract<Model, { algo: 'tree' }>
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [zoom, setZoom] = useState<number | null>(null)
  const { nodes, W, H } = useMemo(() => {
    const nodes: { t: TreeNode; x: number; y: number; px?: number; yes?: boolean }[] = []
    let leaf = 0
    const place = (t: TreeNode, d: number): number => {
      const at = nodes.push({ t, x: 0, y: 20 + d * (NH + GY) }) - 1
      if (!t.left) return (nodes[at].x = 20 + leaf++ * (NW + GX))
      const i = nodes.length
      const a = place(t.left, d + 1)
      const j = nodes.length
      const b = place(t.right!, d + 1)
      const x = (a + b) / 2
      const onehot = isCat(m, t.feature!)
      Object.assign(nodes[i], { px: x, yes: !onehot })
      Object.assign(nodes[j], { px: x, yes: onehot })
      return (nodes[at].x = x)
    }
    place(m.root, 0)
    return { nodes, W: leaf * (NW + GX) + 22, H: (m.depth + 1) * (NH + GY) - GY + 40 }
  }, [m])
  const z = zoom ?? Math.max(0.35, Math.min(1.1, (w - 4) / W, (h - 4) / H))
  const leafRange = useMemo(() => { const v = nodes.map(n => n.t.dist[0]); return [Math.min(...v), Math.max(...v)] }, [nodes])
  return (
    <Frame flush>
      {m.target.kind === 'cat' && <ul className="legend">{m.target.cats.map((c, k) => <li key={c}><i style={{ background: paint(k) }} />{c}</li>)}</ul>}
      <div className="plot scroll treebox" ref={ref}>
        <svg width={Math.max(w - 2, W * z)} height={Math.max(h - 2, H * z)} role="img" aria-label="결정 트리">
          <g transform={`translate(${Math.max(0, (w - 2 - W * z) / 2)} 0) scale(${z})`}>
            {nodes.map((n, i) => n.px !== undefined && (
              <g key={i}><path className="branch" strokeWidth={2 + 7 * (n.t.n / m.root.n)} d={`M${n.px + NW / 2} ${n.y - GY}C${n.px + NW / 2} ${n.y - GY / 2} ${n.x + NW / 2} ${n.y - GY / 2} ${n.x + NW / 2} ${n.y}`} />
                <text className="yes" x={(n.px + n.x) / 2 + NW / 2 + (n.x < n.px ? -14 : 14)} y={n.y - GY / 2 - 4} textAnchor={n.x < n.px ? 'end' : 'start'}>{n.yes ? '예' : '아니요'}</text></g>
            ))}
            {nodes.map((n, i) => <TreeCard key={i} m={m} n={n} range={leafRange} />)}
          </g>
        </svg>
      </div>
      <footer><span>상자를 따라 내려가면 답이 나와요. 선이 굵을수록 그쪽으로 간 행이 많습니다.</span>
        <div className="mini"><button aria-label="축소" onClick={() => setZoom(Math.max(0.25, z / 1.25))}><Minus size={16} /></button><button aria-label="확대" onClick={() => setZoom(Math.min(2, z * 1.25))}><Plus size={16} /></button><button aria-label="전체 보기" onClick={() => setZoom(null)}><Maximize size={15} /></button></div></footer>
    </Frame>
  )
}

/** 부호화된 열 번호가 "열=값" 꼴의 범주 열인지. */
function isCat(m: Model, f: number) {
  let j = 0
  for (const p of m.encoder.parts) { const n = p.kind === 'cat' ? p.cats.length : 1; if (f < j + n) return p.kind === 'cat'; j += n }
  return false
}
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

function TreeCard({ m, n, range }: { m: Extract<Model, { algo: 'tree' }>; n: { t: TreeNode; x: number; y: number }; range: number[] }) {
  const { t, x, y } = n
  const name = t.left ? m.encoder.names[t.feature!] : ''
  const cat = t.left ? isCat(m, t.feature!) : false
  const q = t.left ? (cat ? `${name.replace('=', ' = ')}?` : `${cut(name, 13)} ≤ ${fmt(t.threshold!, 3)}?`) : ''
  const k = m.target.kind === 'cat' ? t.dist.indexOf(Math.max(...t.dist)) : 0
  const answer = m.target.kind === 'cat' ? m.target.cats[k] : fmt(t.dist[0], 3)
  let at = 0
  return (
    <g transform={`translate(${x} ${y})`} className={t.left ? 'card' : 'card leaf'}>
      <title>{`${q ? q + '\n' : ''}${t.n}행\n${m.target.kind === 'cat' ? m.target.cats.map((c, i) => `${c}: ${t.dist[i]}`).join('\n') : `평균 ${fmt(t.dist[0])}`}`}</title>
      <rect width={NW} height={NH} rx="12" />
      <text className="q" x={NW / 2} y="23" textAnchor="middle">{t.left ? cut(q, 22) : cut(answer, 14)}</text>
      <text className="n" x={NW / 2} y="42" textAnchor="middle">{m.target.kind === 'cat' ? `${t.left ? `${cut(answer, 8)} ` : ''}${Math.round((t.dist[k] / t.n) * 100)}% · ${t.n}행` : `${t.left ? `평균 ${answer} · ` : ''}${t.n}행`}</text>
      <g transform="translate(12 53)">{m.target.kind === 'cat'
        ? t.dist.map((v, i) => { const w = (v / t.n) * (NW - 24); at += w; return v > 0 && <rect key={i} className="bar" x={at - w} width={w} height="9" fill={paint(i)} /> })
        : <><rect className="bar" width={NW - 24} height="9" fill="#e8eaee" /><rect className="bar" width={Math.max(3, ((t.dist[0] - range[0]) / (range[1] - range[0] || 1)) * (NW - 24))} height="9" fill={ramp((t.dist[0] - range[0]) / (range[1] - range[0] || 1))} /></>}</g>
    </g>
  )
}
