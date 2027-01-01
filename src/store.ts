import { create } from 'zustand'
import EngineWorker from './engine/worker?worker&inline'
import type { FromWorker, GEdge, GNode, Graph, NodeState, Settings, ToWorker } from './engine/types'
import { freshSettings, SPEC, pairings, whyNot } from './engine/widgets'
import { uniqueName } from './core/names'
import { EXAMPLES } from './examples'
import { allFiles, clearStored, download, dropFile, loadLocal, putFile, saveLocal, type StoredFile } from './storage'

export interface Win { id: string; x: number; y: number; w: number; h: number }
/** 위젯 고르기 메뉴. from/to가 있으면 그 위젯에 이을 수 있는 것만 보여 준다. */
export interface Menu { sx: number; sy: number; x: number; y: number; from?: string; to?: string }

interface State extends Graph {
  name: string
  past: Graph[]
  future: Graph[]
  /** 전체를 새로 불러올 때마다 커진다. 화면 맞춤에 쓴다. */
  loaded: number
  results: Record<string, NodeState>
  busy: boolean
  saved: boolean
  windows: Win[]
  menu: Menu | null
  /** 캔버스에서 이름을 고치고 있는 위젯 */
  naming: string | null
  edgeOpen: string | null
  toast: { text: string; key: number } | null
  dialog: 'save' | 'wipe' | null
  /** 지우기 전에 저장하려고 연 저장 창인지. 닫으면 지우기 창으로 돌아간다. */
  thenWipe: boolean
}

export const useStore = create<State>(() => ({
  name: '', nodes: [], edges: [], past: [], future: [], loaded: 0, results: {}, busy: false, saved: true, windows: [], menu: null, naming: null, edgeOpen: null, toast: null, dialog: null, thenWipe: false,
}))
const { getState: get, setState: set } = useStore
const uid = () => Math.random().toString(36).slice(2, 9)

/* ── 계산 담당과 주고받기 ─────────────────────────── */

let worker: Worker
let version = 0
const files = new Map<string, StoredFile>()

function startWorker() {
  worker = new EngineWorker()
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data
    if (m.t === 'idle') { if (m.version === version) set({ busy: false }) }
    else if (get().nodes.some(n => n.id === m.id)) set(s => ({ results: { ...s.results, [m.id]: m.state } }))
  }
  worker.onerror = () => { set({ busy: false }); toast('계산 중에 문제가 생겼습니다. 다시 시도해 주세요.') }
  for (const f of files.values()) send({ t: 'file', ...f })
}
const send = (m: ToWorker) => worker.postMessage(m)
let timer = 0
function compute() {
  const { nodes, edges } = get()
  set({ busy: true })
  send({ t: 'graph', version: ++version, graph: { nodes, edges } })
}
/** 오래 걸리는 계산을 멈춘다. 계산 담당을 끝내므로 메모리도 바로 비워진다. */
export function stopCompute() {
  worker.terminate()
  startWorker()
  version++
  set(s => ({ busy: false, results: Object.fromEntries(Object.entries(s.results).map(([k, r]) => [k, r.status === 'running' ? { status: 'waiting', summary: '멈춤. 설정을 바꾸면 다시 계산해요' } : r])) }))
}

/* ── 그래프 바꾸기 ───────────────────────────────── */

let lastKey = ''
let lastAt = 0
/** 되돌리기에 남기며 그래프를 바꾼다. key가 같은 연속 변경은 한 번으로 묶는다. */
function commit(f: (g: Graph) => Graph, key = '') {
  const { nodes, edges, past } = get()
  const g = f({ nodes, edges })
  const merge = key !== '' && key === lastKey && Date.now() - lastAt < 1200
  lastKey = key
  lastAt = Date.now()
  apply(g, { past: merge ? past : [...past.slice(-99), { nodes, edges }], future: [] })
}
function apply(g: Graph, more: Partial<State> = {}) {
  const alive = new Set(g.nodes.map(n => n.id))
  set(s => ({
    ...g, ...more, saved: false,
    windows: s.windows.filter(w => alive.has(w.id)),
    results: Object.fromEntries(Object.entries(s.results).filter(([k]) => alive.has(k))),
    edgeOpen: g.edges.some(e => e.id === s.edgeOpen) ? s.edgeOpen : null,
  }))
  clearTimeout(timer)
  timer = window.setTimeout(() => { compute(); persist() }, 40)
}
function persist() {
  const { name, nodes, edges } = get()
  set({ saved: saveLocal(JSON.stringify({ v: 1, name, nodes, edges })) })
}

export function undo() {
  const { past, future, nodes, edges } = get()
  if (!past.length) return
  lastKey = ''
  apply(past[past.length - 1], { past: past.slice(0, -1), future: [{ nodes, edges }, ...future] })
}
export function redo() {
  const { past, future, nodes, edges } = get()
  if (!future.length) return
  lastKey = ''
  apply(future[0], { past: [...past, { nodes, edges }], future: future.slice(1) })
}

const cyclic = (edges: GEdge[], from: string, to: string): boolean => to === from || edges.some(e => e.from === to && cyclic(edges, from, e.to))

export function canConnect(from: string, to: string): boolean {
  const { nodes, edges } = get()
  const a = nodes.find(n => n.id === from), b = nodes.find(n => n.id === to)
  return !!a && !!b && pairings(a.type, b.type).length > 0 && !cyclic(edges, from, to)
}

function link(g: Graph, from: string, to: string): Graph | null {
  const a = g.nodes.find(n => n.id === from)!, b = g.nodes.find(n => n.id === to)!
  let all = pairings(a.type, b.type).filter(p => !g.edges.some(e => e.from === from && e.to === to && e.out === p.out.id && e.in === p.in.id))
  if (!all.length) return null
  const free = all.filter(p => p.in.many || !g.edges.some(e => e.to === to && e.in === p.in.id))
  // 이미 이어진 두 위젯을 다시 이으면 다른 입력으로 보낸다. 빈 입력이 없으면 기존 연결을 바꾼다.
  if (free.length) all = free
  // 그래프와 표에서 고른 행은 살펴볼 때, 전체 데이터는 학습과 변환에 쓰는 것이 자연스럽다.
  const wantAll = !['visual', 'data'].includes(SPEC[b.type].cat) && !a.settings.sel?.length
  const p = (wantAll && all.find(p => p.out.id === 'data' && p.in === all[0].in)) || all[0]
  const edges = p.in.many ? g.edges : g.edges.filter(e => !(e.to === to && e.in === p.in.id))
  return { nodes: g.nodes, edges: [...edges, { id: uid(), from, to, out: p.out.id, in: p.in.id }] }
}

export function connect(from: string, to: string) {
  const { nodes, edges } = get()
  const a = nodes.find(n => n.id === from), b = nodes.find(n => n.id === to)
  if (!a || !b || from === to) return
  if (!pairings(a.type, b.type).length) return toast(whyNot(a.type, b.type))
  if (cyclic(edges, from, to)) return toast('이렇게 이으면 계산이 끝없이 돌아요. 다른 위젯에 이어 주세요.')
  const g = link({ nodes, edges }, from, to)
  if (!g) return toast('이미 이어져 있어요. 연결선을 누르면 보내는 내용을 바꿀 수 있어요.')
  commit(() => g)
}

const nameOf = (n: GNode) => n.title || SPEC[n.type].name
/** 뒤에 오는 위젯부터 이름이 겹치지 않게 번호를 붙인다. 이미 있던 위젯의 이름은 그대로 둔다. */
function distinct(nodes: GNode[]): GNode[] {
  const taken = new Set<string>()
  return nodes.map(n => {
    const old = nameOf(n), name = uniqueName(old, taken)
    taken.add(name)
    return name === old ? n : { ...n, title: name }
  })
}

export function addWidget(type: string, x: number, y: number, o: { from?: string; to?: string } = {}) {
  const id = uid()
  const node: GNode = { id, type, x, y, settings: freshSettings(type) }
  commit(g => {
    let next: Graph = { ...g, nodes: distinct([...g.nodes, node]) }
    if (o.from) next = link(next, o.from, id) ?? next
    if (o.to) next = link(next, id, o.to) ?? next
    return next
  })
  return id
}
export const setSettings = (id: string, patch: Settings) =>
  commit(g => ({ ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, settings: { ...n.settings, ...patch } } : n)) }), `${id}:${Object.keys(patch)}`)
/** typing이면 쓰는 도중이므로 그대로 두고, 다 쓴 뒤에 겹치는 이름에 번호를 붙인다. */
export function rename(id: string, title: string, typing = false) {
  const { nodes } = get()
  const node = nodes.find(n => n.id === id)
  if (!node) return
  const base = SPEC[node.type].name
  const name = typing ? title : uniqueName(title.trim() || base, new Set(nodes.filter(n => n.id !== id).map(nameOf)))
  const next = name && name !== base ? name : undefined
  if (next !== node.title) commit(g => ({ ...g, nodes: g.nodes.map(n => (n.id === id ? { ...n, title: next } : n)) }), `${id}:title`)
}
export const moveNodes = (pos: Map<string, { x: number; y: number }>) => commit(g => ({ ...g, nodes: g.nodes.map(n => ({ ...n, ...pos.get(n.id) })) }))
export const removeItems = (nodes: string[], edges: string[]) => {
  if (nodes.length + edges.length) commit(g => ({ nodes: g.nodes.filter(n => !nodes.includes(n.id)), edges: g.edges.filter(e => !edges.includes(e.id) && !nodes.includes(e.from) && !nodes.includes(e.to)) }))
}
export function duplicate(ids: string[]) {
  const map = new Map(ids.map(i => [i, uid()]))
  commit(g => ({
    nodes: distinct([...g.nodes, ...g.nodes.filter(n => map.has(n.id)).map(n => ({ ...structuredClone(n), id: map.get(n.id)!, x: n.x + 40, y: n.y + 60 }))]),
    edges: [...g.edges, ...g.edges.filter(e => map.has(e.from) && map.has(e.to)).map(e => ({ ...e, id: uid(), from: map.get(e.from)!, to: map.get(e.to)! }))],
  }))
}
export function rewire(id: string, out: string, inp: string) {
  commit(g => {
    const e = g.edges.find(e => e.id === id)!
    const many = SPEC[g.nodes.find(n => n.id === e.to)!.type].inputs.find(i => i.id === inp)!.many
    return { ...g, edges: g.edges.filter(x => x === e || many || !(x.to === e.to && x.in === inp)).map(x => (x === e ? { ...x, out, in: inp } : x)) }
  })
}

/* ── 창, 메뉴, 알림 ──────────────────────────────── */

export function openWindow(id: string) {
  const n = get().nodes.find(n => n.id === id)
  if (!n) return
  const old = get().windows.find(w => w.id === id)
  if (old) return set(s => ({ windows: [...s.windows.filter(w => w !== old), old] }))
  const area = document.querySelector('.stage')!.getBoundingClientRect()
  const [w0, h0] = SPEC[n.type].size
  const w = Math.min(w0, area.width - 24), h = Math.min(h0, area.height - 24)
  const k = get().windows.length % 6
  const x = Math.max(12, Math.min(area.width - w - 12, area.width - w - 28 - k * 36))
  const y = Math.max(12, Math.min(area.height - h - 12, 24 + k * 32))
  set(s => ({ windows: [...s.windows, { id, x, y, w, h }] }))
}
export const closeWindow = (id: string) => set(s => ({ windows: s.windows.filter(w => w.id !== id) }))
export const placeWindow = (id: string, p: Partial<Win>) => set(s => ({ windows: s.windows.map(w => (w.id === id ? { ...w, ...p } : w)) }))

let toastTimer = 0
export function toast(text: string) {
  set({ toast: { text, key: Date.now() } })
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => set({ toast: null }), 4500)
}

/* ── 파일과 프로젝트 ─────────────────────────────── */

/** 작업을 지울 때마다 커진다. 지우기 전에 읽기 시작한 파일이 나중에 들어오지 않게 한다. */
let era = 0

export async function openDataFile(nodeId: string, file: File) {
  const now = era
  try {
    if (file.size > 60e6) throw new Error('60MB보다 큰 파일은 브라우저가 멈출 수 있어 열지 않습니다. 행이나 열을 줄여 주세요.')
    const { readData } = await import('./readFile')
    const f: StoredFile = { id: uid(), name: file.name, text: await readData(file) }
    const node = get().nodes.find(n => n.id === nodeId)
    if (now !== era || !node) return
    files.set(f.id, f)
    send({ t: 'file', ...f })
    // 분석 과정만 담긴 작업에서 파일을 다시 고른 것이면, 정해 둔 목표와 자료형을 그대로 쓴다.
    setSettings(nodeId, { fileId: f.id, fileName: f.name, over: !node.settings.fileId && node.settings.fileName ? node.settings.over : {} })
    void putFile(f)
  } catch (e) { toast((e as Error).message || '파일을 읽지 못했습니다.') }
}

function load(p: { name: string } & Graph) {
  lastKey = ''
  apply({ nodes: distinct(p.nodes), edges: p.edges }, { name: p.name, past: [], future: [], windows: [], results: {}, menu: null, naming: null, loaded: get().loaded + 1 })
}
/** 새로 불러오기 전에 지금 작업을 한 번 되돌릴 수 있게 남겨 둔다. */
function replace(p: { name: string } & Graph) {
  const { nodes, edges } = get()
  load(p)
  if (nodes.length) set({ past: [{ nodes, edges }] })
}
export const loadExample = (i: number) => replace({ name: EXAMPLES[i].name, ...EXAMPLES[i].graph() })
export const newProject = () => replace({ name: '새 분석', nodes: [], edges: [] })
export const setName = (name: string) => { set({ name }); persist() }

/** 기본값과 모양이 다른 설정은 버린다. 손으로 고친 파일이 화면을 멈추지 않게 한다. */
function cleanSettings(type: string, s: unknown): Settings {
  const d = structuredClone(SPEC[type].defaults)
  if (!s || typeof s !== 'object') return d
  for (const [k, v] of Object.entries(s)) if (!Object.hasOwn(d, k) || (typeof v === typeof d[k] && Array.isArray(v) === Array.isArray(d[k]) && v !== null)) d[k] = v
  return d
}

function check(p: any): { name: string; files: StoredFile[] } & Graph {
  const bad = new Error('데이터 스튜디오 작업 파일이 아니거나 내용이 손상되었습니다.')
  if (p?.v !== 1 || !Array.isArray(p.nodes) || !Array.isArray(p.edges)) throw bad
  const nodes: GNode[] = p.nodes.filter((n: any) => typeof n?.id === 'string' && Object.hasOwn(SPEC, n.type) && Number.isFinite(n.x) && Number.isFinite(n.y))
    .map((n: any) => ({ id: n.id, type: n.type, x: n.x, y: n.y, title: typeof n.title === 'string' ? n.title : undefined, settings: cleanSettings(n.type, n.settings) }))
  const type = new Map(nodes.map(n => [n.id, n.type]))
  const edges: GEdge[] = []
  for (const e of p.edges) {
    if (!type.has(e?.from) || !type.has(e.to)) continue
    if (!pairings(type.get(e.from)!, type.get(e.to)!).some(q => q.out.id === e.out && q.in.id === e.in) || cyclic(edges, e.from, e.to)) continue
    edges.push({ id: String(e.id), from: e.from, to: e.to, out: e.out, in: e.in })
  }
  const kept = Array.isArray(p.files) ? p.files.filter((f: any) => typeof f?.id === 'string' && typeof f.name === 'string' && typeof f.text === 'string') : []
  return { name: String(p.name || '불러온 분석'), nodes, edges, files: kept }
}

/** 지금 작업이 쓰는 데이터 파일 */
export const dataInUse = () => [...new Set(get().nodes.flatMap(n => files.get(n.settings.fileId) ?? []))]
/** 작업 파일의 내용. 데이터를 빼면 파일 번호도 지워서, 같은 브라우저에서 열어도 원본이 저절로 이어지지 않는다. */
export function projectText(data: boolean) {
  const { name, nodes, edges } = get()
  const bare = (n: GNode) => (n.settings.fileId === undefined ? n : { ...n, settings: { ...n.settings, fileId: undefined } })
  return JSON.stringify({ v: 1, name, nodes: data ? nodes : nodes.map(bare), edges, files: data ? dataInUse() : [] })
}
export async function saveProject(data = true) {
  const r = await download(`${safeName(get().name || '분석')}${data ? '' : ' (과정만)'}.dstudio`, projectText(data), 'application/json')
  if (r === 'blocked') toast('이 미리보기에서는 파일로 저장할 수 없습니다. 작업은 이 브라우저에 자동으로 저장됩니다.')
}
export async function openProject(file: File) {
  const now = era
  try {
    const p = check(JSON.parse(await file.text()))
    if (now !== era) return
    for (const f of p.files) { files.set(f.id, f); send({ t: 'file', ...f }); void putFile(f) }
    replace(p)
  } catch (e) { toast(e instanceof SyntaxError ? '데이터 스튜디오 작업 파일(.dstudio)이 아닙니다.' : (e as Error).message) }
}
/** 화면, 계산 담당, 예약된 저장에서 지금 작업을 모두 비운다. */
function forget() {
  era++
  clearTimeout(timer)
  lastKey = ''
  worker.terminate()
  files.clear()
  version++
  set(s => ({ name: '새 분석', nodes: [], edges: [], past: [], future: [], results: {}, windows: [], menu: null, naming: null, edgeOpen: null, dialog: null, thenWipe: false, busy: false, saved: false, loaded: s.loaded + 1 }))
  startWorker()
}
// 다른 탭이 옛 작업을 다시 저장하면 지운 것이 되살아나므로 함께 비운다.
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('ieum')
if (tabs) tabs.onmessage = e => { if (e.data === 'wipe') { forget(); toast('다른 탭에서 작업을 지웠어요.') } }
export async function wipe() {
  forget()
  tabs?.postMessage('wipe')
  toast(await clearStored() ? '이 기기에서 작업을 지웠어요.' : '브라우저에 저장된 내용을 다 지우지 못했습니다. 브라우저 설정에서 이 사이트의 데이터를 지워 주세요.')
}
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 80)

export async function start() {
  startWorker()
  let p: ReturnType<typeof check> | null = null
  try { const raw = loadLocal(); if (raw) p = check(JSON.parse(raw)) } catch { /* 읽을 수 없으면 예제로 시작한다 */ }
  const used = new Set(p?.nodes.map(n => n.settings.fileId))
  for (const f of await allFiles()) {
    if (used.has(f.id)) { files.set(f.id, f); send({ t: 'file', ...f }) } else void dropFile(f.id)
  }
  load(p ?? { name: EXAMPLES[0].name, ...EXAMPLES[0].graph() })
}
