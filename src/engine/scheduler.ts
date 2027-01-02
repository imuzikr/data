import { about } from './about'
import { run, type Files, type Inputs } from './run'
import type { Table } from '../core/table'
import type { EvalResult } from '../ml/evaluate'
import type { Model } from '../ml/models'
import type { Graph, GNode, NodeState, Payload, Port } from './types'
import { SPEC } from './widgets'

interface Cached { sig: string; outputs: Record<string, Payload | undefined>; state: NodeState }

/**
 * 연결 순서대로 계산한다. 위젯마다 "설정 + 앞 위젯의 서명"으로 서명을 만들고,
 * 서명이 그대로면 이전 결과를 다시 쓴다. 그래서 바뀐 위젯과 그 뒤만 계산된다.
 */
export class Scheduler {
  private cache = new Map<string, Cached>()
  files: Files = new Map()
  constructor(private emit: (id: string, s: NodeState) => void) {}

  /** want는 화면에 결과가 없는 위젯이다. 저장한 작업을 그대로 다시 열었을 때처럼 계산은 이미 했어도 결과는 다시 보낸다. */
  async update(g: Graph, stale: () => boolean, pause: () => Promise<void>, want: string[] = []) {
    const alive = new Set(g.nodes.map(n => n.id))
    for (const id of this.cache.keys()) if (!alive.has(id)) this.cache.delete(id)
    for (const node of order(g)) {
      const links = g.edges.filter(e => e.to === node.id)
      const { title, sig } = this.signature(node, links)
      const old = this.cache.get(node.id)
      if (old?.sig === sig) { if (want.includes(node.id)) this.emit(node.id, old.state); continue }
      const inputs: Inputs = {}
      let waiting = ''
      for (const l of links) {
        const up = this.cache.get(l.from)
        const v = up?.outputs[l.out]
        if (v !== undefined) (inputs[l.in] ??= []).push(v)
        else waiting ||= up?.state.status === 'ready' ? '앞 위젯에 학습할 데이터를 이어 주세요' : up?.state.status === 'done' ? '앞 위젯에서 선택한 데이터가 없어요' : up?.state.status === 'held' || up?.state.status === 'error' ? '앞 위젯을 확인해 주세요' : '앞 위젯을 기다려요'
      }
      const spec = SPEC[node.type]
      const missing = spec.inputs.find(i => !i.optional && !inputs[i.id])
      const connected = missing && links.some(l => l.in === missing.id)
      let done: Omit<Cached, 'sig'>
      if (missing || waiting) done = { outputs: {}, state: { status: 'waiting', summary: connected || !missing ? waiting : `${missing.label} 연결 필요` } }
      else if (node.type === 'file' && !node.settings.fileId) done = { outputs: {}, state: { status: 'waiting', summary: node.settings.fileName ? `"${node.settings.fileName}" 파일을 다시 골라 주세요` : '파일을 열어 주세요' } }
      else {
        this.emit(node.id, { ...this.cache.get(node.id)?.state, summary: '계산 중', status: 'running' })
        await pause()
        if (stale()) return
        try {
          const r = run(node.type, title, node.settings, inputs, this.files)
          // 행 번호를 새로 매긴 표에는 어디서 온 번호인지 적어 둔다. 창끼리 같은 행을 함께 강조할 때 쓴다.
          for (const p of spec.outputs) { const t = p.type === 'data' && (r.outputs[p.id] as Table | undefined); if (t && !t.root) t.root = `${node.id}:${p.id}:${sig}` }
          done = { outputs: r.outputs, state: { status: r.status ?? 'done', summary: r.summary, view: r.view, flow: flowOf(r.outputs, spec.outputs), about: about(node.type, node.settings, inputs, r) } }
        } catch (e) {
          done = { outputs: {}, state: { status: 'error', summary: (e as Error).message } }
        }
      }
      this.cache.set(node.id, { sig, ...done })
      this.emit(node.id, done.state)
    }
  }

  private signature(node: GNode, links: Graph['edges']) {
    const title = node.title || SPEC[node.type].name
    const ups = links.map(l => `${l.in}<${l.out}@${this.cache.get(l.from)?.sig ?? ''}`)
    const file = node.settings.fileId ? this.files.has(node.settings.fileId) : ''
    // 표를 어떻게 보일지는 결과와 상관없으므로, 바꿔도 뒤의 위젯까지 다시 계산하지 않는다.
    const settings = node.type === 'table' ? { ...node.settings, bars: 0, tint: 0 } : node.settings
    return { title, sig: hash(JSON.stringify([node.id, node.type, SPEC[node.type].cat === 'model' ? title : '', settings, file, ups])) }
  }
}

/** 연결선에 적을 양. */
function flowOf(out: Record<string, Payload | undefined>, ports: Port[]) {
  const flow: Record<string, string> = {}
  for (const { id, type } of ports) {
    const v = out[id]
    if (v === undefined) continue
    flow[id] = type === 'data' ? `${(v as Table).n.toLocaleString()}행`
      : type === 'eval' ? `모델 ${(v as EvalResult).runs.length}개`
      : type === 'model' ? `${(v as Model).trainedOn.toLocaleString()}행으로 배움` : '배우기 전'
  }
  return flow
}

function order(g: Graph): GNode[] {
  const byId = new Map(g.nodes.map(n => [n.id, n]))
  const seen = new Set<string>()
  const out: GNode[] = []
  const visit = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    for (const e of g.edges) if (e.to === id && byId.has(e.from)) visit(e.from)
    out.push(byId.get(id)!)
  }
  g.nodes.forEach(n => visit(n.id))
  return out
}

/** 53비트 문자열 해시(cyrb53). */
function hash(s: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
