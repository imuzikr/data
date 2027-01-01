import { Scheduler } from './scheduler'
import type { FromWorker, ToWorker } from './types'

let latest = 0
let busy: Promise<void> = Promise.resolve()
const post = (m: FromWorker) => self.postMessage(m)
const engine = new Scheduler((id, state) => post({ t: 'state', id, state, version: latest }))
// 새 요청이 끼어들 수 있도록 위젯 사이마다 잠깐 쉰다.
const pause = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r() }; c.port2.postMessage(0) })

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.t === 'file') { engine.files.set(m.id, { name: m.name, text: m.text }); return }
  latest = m.version
  const stale = () => m.version !== latest
  busy = busy.then(async () => {
    if (stale()) return
    await engine.update(m.graph, stale, pause, m.want)
    if (!stale()) post({ t: 'idle', version: m.version })
  })
}
