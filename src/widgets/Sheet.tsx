import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, Target, X } from 'lucide-react'
import { fill, headed, oddCells, readPaste, readSheet, SHEET_COLS, SHEET_ROWS, type Sheet } from '../core/sheet'
import type { Settings } from '../engine/types'
import { setSettings, toast } from '../store'
import { Frame } from './Frame'
import { useLinked, useSize, type ViewProps } from './parts'

const H = 36
const KIND = { num: '숫자', cat: '범주', text: '글자' } as const
type At = { r: number; c: number }

/** 칸을 눌러 바로 적는 표. 아래에는 늘 빈 줄이 하나 있어서, 거기에 적으면 줄이 늘어난다. */
export function InputView({ id, s, view }: ViewProps) {
  const set = (p: Settings) => setSettings(id, p, true)
  const sheet = useMemo(() => readSheet(s), [s.cols, s.rows])
  const now = useRef(sheet)
  now.current = sheet
  const { cols, rows } = sheet
  const kinds: Record<string, keyof typeof KIND> = view?.kinds ?? {}
  const hot = useLinked(view?.table)
  const [ref, { h }] = useSize<HTMLDivElement>()
  const [top, setTop] = useState(0)
  const [at, setAt] = useState<At | null>(null)
  // 쓰는 중인 칸 하나만 따로 들고 있다가, 칸을 떠날 때 표에 넣는다. r이 -1이면 열 이름이다.
  const [draft, setDraft] = useState<(At & { text: string }) | null>(null)
  const pen = useRef(draft)
  pen.current = draft
  const goal = useRef<At | null>(null)
  const save = (n: Sheet) => { now.current = n; set({ cols: n.cols, rows: n.rows }) }
  const commit = () => {
    const d = pen.current
    pen.current = null
    setDraft(null)
    if (!d) return
    const { cols, rows } = now.current
    if (d.r < 0) { if (d.text.trim() && d.text.trim() !== cols[d.c].name) save(readSheet({ cols: cols.map((c, j) => (j === d.c ? { ...c, name: d.text } : c)), rows })); return }
    if ((rows[d.r]?.[d.c] ?? '') === d.text.trim()) return
    const next = rows.slice()
    while (next.length <= d.r) next.push(cols.map(() => ''))
    next[d.r] = next[d.r].map((v, j) => (j === d.c ? d.text.trim() : v))
    save({ cols, rows: next })
  }
  const keep = useRef(commit)
  keep.current = commit
  useEffect(() => () => keep.current(), [])
  const last = Math.min(rows.length, SHEET_ROWS - 1)
  const find = (p: At) => ref.current?.querySelector<HTMLInputElement>(`[data-at="${p.r}:${p.c}"]`)
  const go = (r: number, c: number) => {
    const p = { r: Math.max(-1, Math.min(r, Math.min(now.current.rows.length, SHEET_ROWS - 1))), c: Math.max(0, Math.min(now.current.cols.length - 1, c)) }, el = ref.current!
    if (p.r >= 0) { const y = p.r * H; if (y < el.scrollTop) el.scrollTop = y; else if (y + 2 * H + 34 > el.scrollTop + el.clientHeight) el.scrollTop = y + 2 * H + 34 - el.clientHeight }
    goal.current = p
    const f = find(p)
    if (f) { goal.current = null; f.focus() } else setTop(el.scrollTop)
  }
  // 새로 생긴 줄이나 화면 밖에 있던 칸은 그려진 다음에 옮겨 간다.
  useLayoutEffect(() => { const p = goal.current, f = p && find(p); if (f) { goal.current = null; f.focus() } })
  const key = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    // 한글을 조합하는 중의 Enter는 글자를 마치는 것이므로 칸을 옮기지 않는다.
    if (e.nativeEvent.isComposing) return
    const k = e.key, box = e.currentTarget
    if (k === 'Enter' || k === 'ArrowDown') { e.preventDefault(); commit(); go(r + (k === 'Enter' && e.shiftKey ? -1 : 1), c) }
    else if (k === 'ArrowUp') { e.preventDefault(); commit(); go(r - 1, c) }
    else if (k === 'ArrowLeft' && box.selectionEnd === 0 && c) { e.preventDefault(); commit(); go(r, c - 1) }
    else if (k === 'ArrowRight' && box.selectionStart === box.value.length && c < cols.length - 1) { e.preventDefault(); commit(); go(r, c + 1) }
    else if (k === 'Escape' && pen.current) { e.stopPropagation(); pen.current = null; setDraft(null) }
  }
  const paste = (e: React.ClipboardEvent, r: number, c: number) => {
    const p = readPaste(e.clipboardData.getData('text/plain'))
    if (!p) return
    e.preventDefault()
    pen.current = null; setDraft(null)
    const fresh = !now.current.rows.some(x => x.some(v => v))
    // 빈 표에 열 이름까지 함께 붙여 넣으면 처음에 있던 열 이름은 버린다.
    const whole = fresh && c === 0 && r <= 0 && headed(p), named = whole || r < 0
    const { sheet, cut } = fill(whole ? { cols: [], rows: [] } : now.current, p, named ? -1 : r, c)
    save(sheet)
    toast(cut ? `${SHEET_ROWS.toLocaleString()}행, ${SHEET_COLS}열까지만 넣었어요.` : `${p.length - (named ? 1 : 0)}행을 붙여 넣었어요.`)
  }
  const field = (r: number, c: number, value: string) => ({
    'data-at': `${r}:${c}`, autoComplete: 'off', spellCheck: false, value: draft?.r === r && draft.c === c ? draft.text : value,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => { setAt({ r, c }); e.target.select() },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ r, c, text: e.target.value }),
    onBlur: commit, onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => key(e, r, c), onPaste: (e: React.ClipboardEvent) => paste(e, r, c),
  })
  const odd = useMemo(() => cols.map((_, c) => new Set(oddCells(sheet, c))), [sheet])
  const off = cols.findIndex((_, c) => odd[c].size)
  const from = Math.max(0, Math.floor(top / H) - 5), to = Math.min(last, from + Math.ceil(h / H) + 11)
  const grid = `48px repeat(${cols.length}, minmax(118px, 1fr)) 46px`, wide = `max(100%, ${94 + cols.length * 118}px)`
  const used = rows.filter(r => r.some(v => v)).length
  const change = (f: (s: Sheet) => Sheet) => { commit(); save(readSheet(f(now.current))) }
  return (
    <Frame flush>
      <div className="sheet" ref={ref} onScroll={e => setTop(e.currentTarget.scrollTop)}>
        <div className="line head" style={{ gridTemplateColumns: grid, width: wide }}>
          <span />
          {cols.map((c, j) => <div key={j} className={c.target ? 'goal' : ''}>
            <input aria-label={`${j + 1}번째 열 이름`} {...field(-1, j, c.name)} />
            <div><select aria-label={`${c.name}의 종류`} value={c.kind ?? ''} onChange={e => change(s => ({ ...s, cols: s.cols.map((x, k) => (k === j ? { ...x, kind: (e.target.value || undefined) as never, ...(e.target.value === 'text' ? { target: false } : {}) } : x)) }))}>
              <option value="">{!c.kind && kinds[c.name] ? `${KIND[kinds[c.name]]}(자동)` : '자동'}</option>{Object.entries(KIND).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              <button aria-label={`${c.name}을(를) 목표로`} aria-pressed={!!c.target} title="맞히고 싶은 열이면 목표로 정하기" disabled={kinds[c.name] === 'text'} onClick={() => change(s => ({ ...s, cols: s.cols.map((x, k) => ({ ...x, target: k === j && !x.target })) }))}><Target size={15} /></button>
              <button aria-label={`${c.name} 열 지우기`} title="열 지우기" disabled={cols.length < 2} onClick={() => { setAt(null); change(s => ({ cols: s.cols.filter((_, k) => k !== j), rows: s.rows.map(r => r.filter((_, k) => k !== j)) })) }}><X size={15} /></button></div>
          </div>)}
          <button className="plus" aria-label="열 더하기" title="열 더하기" disabled={cols.length >= SHEET_COLS} onClick={() => { const c = cols.length; change(s => ({ cols: [...s.cols, { name: '' }], rows: s.rows.map(r => [...r, '']) })); goal.current = { r: -1, c } }}><Plus size={18} /></button>
        </div>
        <div style={{ height: (last + 1) * H, position: 'relative', width: wide }}>
          {Array.from({ length: to - from + 1 }, (_, k) => from + k).map(r => <div key={r} className={`line${hot?.has(r) ? ' hot' : ''}${r === rows.length ? ' new' : ''}`} style={{ gridTemplateColumns: grid, top: r * H }}>
            <span className="no">{r === rows.length ? '+' : r + 1}</span>
            {cols.map((c, j) => <input key={j} aria-label={`${r + 1}행 ${c.name}`} className={`${kinds[c.name] === 'num' ? 'n' : ''}${odd[j].has(r) ? ' odd' : ''}`} placeholder={r === 0 && rows.length === 0 && j === 0 ? '여기에 적으세요' : undefined} {...field(r, j, rows[r]?.[j] ?? '')} />)}
            <span /></div>)}
        </div>
      </div>
      {off >= 0 && <p className="sheet-tip" role="status"><b>{cols[off].name}</b> 열의 {[...odd[off]].slice(0, 3).map(r => r + 1).join(', ')}행{odd[off].size > 3 ? ` 등 ${odd[off].size}곳` : ''}이 숫자가 아니에요. {cols[off].kind === 'num' ? '그 칸은 빈칸으로 다뤄요.' : '고치면 숫자 열이 돼요.'}</p>}
      <footer>{at && at.r >= 0 && at.r < rows.length
        ? <><b>{at.r + 1}행</b><button onPointerDown={e => e.preventDefault()} onClick={() => { const r = at.r; change(s => ({ ...s, rows: [...s.rows.slice(0, r), s.cols.map(() => ''), ...s.rows.slice(r)] })); go(r, at.c) }}>위에 빈 줄 넣기</button><button onPointerDown={e => e.preventDefault()} onClick={() => { const r = at.r; pen.current = null; setDraft(null); change(s => ({ ...s, rows: s.rows.filter((_, i) => i !== r) })); if (r >= now.current.rows.length) setAt(null) }}>이 줄 지우기</button></>
        : <span>{used ? `${used.toLocaleString()}행 · ${cols.length}열` : 'Enter를 누르면 아래 칸으로 가요.'}</span>}
        <span className="by-mouse">엑셀이나 구글 시트에서 복사해 붙여 넣을 수도 있어요.</span></footer>
    </Frame>
  )
}
