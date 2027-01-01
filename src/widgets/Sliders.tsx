import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Plus, X } from 'lucide-react'
import { badName, freeName, newSlider, snap, stepOf, type Slider } from '../core/sliders'
import { slide, toast, useStore } from '../store'

/** 쓰는 동안에는 그대로 두고, 다 쓴 뒤(Enter나 다른 곳을 누를 때)에 반영한다. 쓸 수 없는 값이면 되돌린다. */
function Cell({ value, label, cls, save, numeric }: { value: string; label: string; cls: string; save: (v: string) => void; numeric?: boolean }) {
  const [text, set] = useState<string | null>(null)
  const done = () => { if (text !== null && text.trim() !== value) save(text.trim()); set(null) }
  return <input className={cls} aria-label={label} inputMode={numeric ? 'text' : undefined} value={text ?? value} onFocus={e => e.target.select()} onChange={e => set(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
}
const numberOf = (s: string) => { const v = s.replace(/,/g, '').replace(/−/g, '-'); return v === '' ? NaN : Number(v) }
const write = (v: number) => String(+v.toPrecision(8)).replace('-', '−')

/** 슬라이더 묶음. 이름을 바꾸면 renamed로 [전, 후]를 함께 알린다. */
export function Sliders({ list, taken, onChange }: { list: Slider[]; taken: string[]; onChange: (l: Slider[], renamed?: [string, string]) => void }) {
  const [playing, play] = useState<string | null>(null)
  const now = useRef({ list, onChange })
  now.current = { list, onChange }
  const fix = (k: number, p: Partial<Slider>) => list.map((s, i) => (i === k ? { ...s, ...p } : s))
  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => {
      const { list, onChange } = now.current, s = list.find(s => s.name === playing)
      if (!s || s.value >= s.max) return play(null)
      onChange(list.map(x => (x === s ? { ...s, value: snap(s, s.value + Math.max(stepOf(s), (s.max - s.min) / 100)) } : x)))
    }, 70)
    return () => clearInterval(t)
  }, [playing])
  const others = (k: number) => [...taken, ...list.filter((_, i) => i !== k).map(s => s.name)]
  return (
    <div className="sliders">
      {list.map((s, k) => <div key={k} className="slider1" role="group" aria-label={`슬라이더 ${s.name}`}>
        <Cell cls="nm" label="슬라이더 이름" value={s.name} save={name => { const bad = badName(name, others(k)); if (bad) toast(bad); else { play(null); onChange(fix(k, { name }), [s.name, name]) } }} /><span>=</span>
        <Cell cls="val" label={`${s.name}의 값`} numeric value={write(s.value)} save={t => { const v = numberOf(t); if (Number.isFinite(v)) onChange(fix(k, { value: v, min: Math.min(s.min, v), max: Math.max(s.max, v) })) }} />
        <div className="track"><Cell cls="end" label={`${s.name}의 가장 작은 값`} numeric value={write(s.min)} save={t => { const v = numberOf(t); if (v < s.max) onChange(fix(k, { min: v, value: Math.max(v, s.value) })) }} />
          <input type="range" aria-label={s.name} min={s.min} max={s.max} step="any" value={s.value} onChange={e => { play(null); onChange(fix(k, { value: snap(s, +e.target.value) })) }}
            onKeyDown={e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); play(null); onChange(fix(k, { value: snap(s, s.value + d * stepOf(s)) })) } }} />
          <Cell cls="end" label={`${s.name}의 가장 큰 값`} numeric value={write(s.max)} save={t => { const v = numberOf(t); if (v > s.min) onChange(fix(k, { max: v, value: Math.min(v, s.value) })) }} /></div>
        <button aria-label={playing === s.name ? '멈추기' : `${s.name} 저절로 움직이기`} title={playing === s.name ? '멈추기' : '저절로 움직이기'} onClick={() => {
          if (playing === s.name) return play(null)
          if (s.value >= s.max) onChange(fix(k, { value: s.min }))
          play(s.name)
        }}>{playing === s.name ? <Pause size={16} /> : <Play size={16} />}</button>
        <button aria-label={`슬라이더 ${s.name} 지우기`} title="지우기" onClick={() => { play(null); onChange(list.filter((_, i) => i !== k)) }}><X size={16} /></button>
      </div>)}
      {list.length < 12 && <button className="ghost" onClick={() => onChange([...list, newSlider(freeName([...taken, ...list.map(s => s.name)]))])}><Plus size={16} />슬라이더 더하기</button>}
    </div>
  )
}

/**
 * 다시 계산해야 하는 슬라이더의 값. 화면은 바로 움직이고, 계산은 앞의 것이 끝난 뒤에 가장 새로운 값으로 이어 간다.
 * 그래야 계산이 밀리지 않으면서, 끄는 동안에도 뒤의 그래프가 따라 움직인다.
 */
export function usePumped(id: string, saved: Slider[]) {
  const [list, show] = useState(saved)
  const q = useRef<{ next: Slider[] | null; stop: (() => void) | null }>({ next: null, stop: null })
  const text = JSON.stringify(saved), last = useRef(saved)
  last.current = saved
  useEffect(() => { if (!q.current.next && !q.current.stop) show(saved) }, [text])
  const go = () => {
    const { next, stop } = q.current
    if (stop || !next) return
    q.current.next = null
    let began = false
    const end = () => { clearTimeout(t); off(); q.current.stop = null; if (q.current.next) go(); else show(last.current) }
    const off = useStore.subscribe(s => { if (s.busy) began = true; else if (began) end() })
    const t = window.setTimeout(end, 1500)
    q.current.stop = () => { clearTimeout(t); off() }
    slide(id, { sliders: next })
  }
  useEffect(() => () => { const { next, stop } = q.current; stop?.(); q.current = { next: null, stop: null }; if (next) slide(id, { sliders: next }) }, [id])
  return [list, (l: Slider[]) => { show(l); q.current.next = l; go() }] as const
}
