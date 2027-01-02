import { features, fmt, target, type Column, type Table } from '../core/table'
import type { EvalResult } from '../ml/evaluate'
import type { Model } from '../ml/models'
import type { Inputs } from './run'
import type { Fact, RunResult, Settings } from './types'
import { SPEC } from './widgets'

const KIND = { num: '숫자', cat: '범주', text: '글자' } as const
const n = (v: number, unit = '개') => `${v.toLocaleString()}${unit}`
const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const list = (l: { name: string }[]) => l.slice(0, 40).map(c => c.name).join(', ')
const goal = (y: Pick<Column, 'name' | 'kind' | 'cats'>): Fact => ({ label: '목표', value: y.name, sub: y.kind === 'cat' ? `범주 ${y.cats.length}개` : KIND[y.kind] })

// 같은 표가 여러 위젯으로 이어질 때 빈칸을 다시 세지 않는다.
const known = new WeakMap<Table, Fact[]>()
/** 표에 무엇이 들었는지 */
export function tableFacts(t: Table): Fact[] {
  const old = known.get(t)
  if (old) return old
  let cells = 0
  const lack = new Uint8Array(t.n)
  for (const c of t.cols) for (let i = 0; i < t.n; i++) if (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i])) { cells++; lack[i] = 1 }
  const f = features(t), y = target(t), meta = t.cols.filter(c => c.role === 'meta')
  const facts: Fact[] = [
    { label: '행', value: n(t.n) },
    cells ? { label: '결측치', value: n(cells), sub: `${n(lack.reduce((a, b) => a + b, 0), '행')}에 있음`, warn: true } : { label: '결측치', value: '' },
    { label: '특성', value: f.length ? n(f.length) : '', sub: (['num', 'cat'] as const).flatMap(k => { const q = f.filter(c => c.kind === k).length; return q ? `${KIND[k]} ${q}` : [] }).join(', '), title: list(f) },
    y ? goal(y) : { label: '목표', value: '' },
    { label: '메타', value: meta.length ? n(meta.length) : '', title: list(meta) },
  ]
  known.set(t, facts)
  return facts
}

/** 학습된 모델이 무엇을 배웠는지 */
function modelFacts(m: Model): Fact[] {
  const p = m.encoder.parts
  return [
    { label: '학습한 행', value: n(m.trainedOn) },
    { label: '특성', value: n(p.length), sub: m.encoder.names.length > p.length ? `0/1로 펼쳐 ${m.encoder.names.length}개` : '', title: list(p) },
    goal(m.target as Column),
  ]
}
const evalFacts = (e: EvalResult): Fact[] => [
  { label: '모델', value: n(e.runs.length), title: list(e.runs) },
  goal(e.target as Column),
  { label: '평가한 행', value: n(e.cover.used), ...(e.cover.used < e.cover.total ? { sub: `${n(e.cover.total)} 중`, warn: true } : {}) },
]

/** 위젯 창 왼쪽 위에 보일 정보. 앞은 들어온 것, 뒤는 이 위젯이 만든 결과다. */
export function about(type: string, s: Settings, inp: Inputs, r: RunResult): { base: Fact[]; made: Fact[] } | undefined {
  const t = inp.data?.[0] as Table | undefined, v = r.view ?? {}
  const made: Fact[] = []
  const say = (label: string, value: string, more?: Partial<Fact>) => made.push({ label, value, ...more })
  const grown = (out?: Table) => { if (out) { say('행', n(out.n)); say('열', n(out.cols.length), t && out.cols.length !== t.cols.length ? { sub: `처음 ${n(t.cols.length)}` } : {}) } }
  const out = r.outputs[SPEC[type].outputs.find(p => p.type === 'data')?.id ?? '']  as Table | undefined
  switch (type) {
    case 'file': case 'dataset': case 'input': case 'paint': return out && { base: tableFacts(out), made }
    case 'merge': {
      const all = [t!, ...(inp.extra as Table[])]
      grown(out)
      if (s.way !== 'stack' && v.matched !== undefined) say('짝 찾은 행', n(v.matched), v.matched ? {} : { warn: true })
      return { base: all.map((x, i) => ({ label: i ? (all.length > 2 ? `추가 ${i}` : '추가 데이터') : '데이터', value: n(x.n, '행'), sub: n(x.cols.length, '열'), title: x.name })), made }
    }
    case 'treeview': case 'confusion': case 'roc': {
      if (type === 'treeview') { const m = inp.model[0] as Extract<Model, { algo: 'tree' }>; say('잎', n(m.leaves)); say('깊이', String(m.depth)); return { base: modelFacts(m), made } }
      if (type === 'confusion') { const right = (v.matrix as number[][]).reduce((a, q, k) => a + q[k], 0), all = (v.matrix as number[][]).flat().reduce((a, b) => a + b, 0); say('맞은 행', n(right), { sub: all ? pct(right / all) : '' }); say('틀린 행', n(all - right)) }
      else { say(v.cls, n(v.pos, '행')); say('나머지', n(v.neg, '행')) }
      return { base: evalFacts(inp.eval[0] as EvalResult), made }
    }
    case 'test': {
      const e = r.outputs.eval as EvalResult | undefined
      if (v.cover) say('평가한 행', n(e ? v.cover.used : 0), e && v.cover.used === v.cover.total ? {} : { sub: `${n(v.cover.total)} 중`, warn: true })
      say('모델', n(inp.learner.length), { title: list(inp.learner as { name: string }[]) })
      if (inp.test?.length) say('시험 데이터', n((inp.test[0] as Table).n, '행'))
      break
    }
    case 'predict': case 'importance': say('모델', n(inp.model.length), { title: list(inp.model as Model[]) }); break
    case 'rows': say('고른 행', n(v.match), { sub: t!.n ? pct(v.match / t!.n) : '' }); say('나머지', n(t!.n - v.match)); break
    case 'sampler': say('뽑은 행', n(v.pick), { sub: t!.n ? pct(v.pick / t!.n) : '' }); say('나머지', n(v.rest)); break
    case 'columns': case 'continuize': case 'discretize': {
      const f = features(out!)
      say('특성', f.length ? n(f.length) : '', { sub: (['num', 'cat'] as const).flatMap(k => { const q = f.filter(c => c.kind === k).length; return q ? `${KIND[k]} ${q}` : [] }).join(', '), title: list(f) })
      if (type === 'columns') { const y = target(out!); made.push(y ? goal(y) : { label: '목표', value: '' }) }
      break
    }
    case 'impute': say('행', n(v.out)); say('결측치', v.left ? n(v.left) : '', v.left ? { warn: true } : {}); break
    case 'groupby': if (out) { say('집단', n(out.n)); say('열', n(out.cols.length)) } break
    case 'formula': say('새 열', v.made ? n(v.made) : ''); break
    case 'pca': say('주성분', n(v.k)); say('남은 정보', pct((v.ratio as number[]).slice(0, v.k).reduce((a, b) => a + b, 0))); break
    case 'corr': say('변수', n(v.names.length), { title: v.names.join(', ') }); break
    case 'kmeans': say('묶음', n(v.k)); say('실루엣', (v.scores as { k: number; silhouette: number }[]).find(x => x.k === v.k)!.silhouette.toFixed(3)); break
    case 'silhouette': say('묶음', n(v.parts.length)); say('평균 실루엣', v.mean.toFixed(3)); break
  }
  const m = r.outputs.model as Model | undefined
  if (SPEC[type].cat === 'model' && m) {
    made.push(modelFacts(m)[0])
    if (m.algo === 'tree') { say('잎', n(m.leaves)); say('깊이', String(m.depth)) }
    if (m.algo === 'forest') say('나무', n(m.roots.length, '그루'))
    if (m.algo === 'linear') say('R²', m.r2.toFixed(3))
    if (m.algo === 'svm') say('서포트 벡터', n(m.supports.reduce((a, b) => a + b, 0)))
    if (m.algo === 'neural') say('마지막 손실', fmt(m.loss[m.loss.length - 1], 3))
  }
  return t && { base: tableFacts(t), made }
}
