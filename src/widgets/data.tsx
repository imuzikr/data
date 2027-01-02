import { useMemo, useRef, useState } from 'react'
import { Copy, Download, FileUp, ListPlus, ListRestart, Plus, Trash2, X } from 'lucide-react'
import { features, target, toCSV, type Column, type Table } from '../core/table'
import { extent } from '../core/stats'
import { DATASETS } from '../datasets'
import type { Condition } from '../engine/types'
import { openDataFile, safeName, toast } from '../store'
import { download } from '../storage'
import { Grid, type Sort } from './Grid'
import { Check, Seg, names, paint, ramp, useSet, type ViewProps } from './parts'

const KIND = { num: '숫자', cat: '범주', text: '글자' } as const
const ROLES = [['feature', '특성'], ['target', '목표'], ['meta', '메타'], ['skip', '제외']] as const

function RoleList({ cols, role, onRole, onKind }: { cols: Column[]; role: (c: Column) => string; onRole: (n: string, r: string) => void; onKind?: (n: string, k: string) => void }) {
  return (
    <ul className="roles">
      {cols.map(c => (
        <li key={c.name} className={role(c)}>
          <b title={c.name}>{c.name}</b>
          {onKind
            ? <select aria-label={`${c.name}의 종류`} value={c.kind} onChange={e => onKind(c.name, e.target.value)}>{Object.entries(KIND).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            : <small>{KIND[c.kind]}</small>}
          <div className="seg" role="group" aria-label={`${c.name}의 역할`}>
            {ROLES.map(([r, n]) => <button key={r} aria-pressed={role(c) === r} disabled={c.kind === 'text' && (r === 'feature' || r === 'target')} onClick={() => onRole(c.name, r)}>{n}</button>)}
          </div>
        </li>
      ))}
    </ul>
  )
}

export function FileView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (f?: File) => { if (f) void openDataFile(id, f) }
  const t: Table | undefined = view?.all
  const change = (n: string, p: object) => {
    const o = structuredClone(s.over)
    if ('role' in p && p.role === 'target') for (const k in o) if (o[k].role === 'target') o[k].role = 'feature'
    o[n] = { ...o[n], ...p }
    set({ over: o })
  }
  return (
    <div className="body">
      <button className={`dropzone ${over ? 'over' : ''} ${t ? 'small' : ''}`} onClick={() => input.current!.click()}
        onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}>
        <FileUp size={t ? 20 : 34} />
        <b>{s.fileName && !s.fileId ? `"${s.fileName}" 파일을 다시 골라 주세요` : s.fileName ?? '파일을 끌어다 놓거나 눌러서 고르세요'}</b>
        <small>{t ? '눌러서 다른 파일 열기' : s.fileName && !s.fileId ? '분석 과정만 저장된 작업이라 데이터는 들어 있지 않아요.' : 'CSV, TSV, 엑셀(.xlsx). 파일은 이 기기 밖으로 나가지 않습니다.'}</small>
      </button>
      <input ref={input} type="file" accept=".csv,.tsv,.txt,.xlsx" hidden onChange={e => { take(e.target.files?.[0]); e.target.value = '' }} />
      {t && <>
        <p className="lead">맞히고 싶은 열이 있으면 <b>목표</b>로 정하세요.</p>
        <RoleList cols={t.cols} role={c => s.over[c.name]?.role ?? c.role} onRole={(n, role) => change(n, { role })} onKind={(n, kind) => change(n, { kind, ...(kind === 'text' ? { role: undefined } : {}) })} />
      </>}
    </div>
  )
}

export function DatasetView({ id, s }: ViewProps) {
  const set = useSet(id)
  return (
    <div className="body">
      <ul className="cards">
        {DATASETS.map(d => (
          <li key={d.id}><button aria-pressed={d.id === s.id} onClick={() => set({ id: d.id })}><b>{d.name}</b><em>{d.task}</em><p>{d.about}</p><small>출처: {d.source}</small></button></li>
        ))}
      </ul>
    </div>
  )
}

/** 표에 무엇이 들었는지 한 줄로 알려 준다. */
function TableInfo({ t }: { t: Table }) {
  const f = features(t), y = target(t), meta = t.cols.filter(c => c.role === 'meta')
  const gaps = useMemo(() => {
    let cells = 0
    const rows = new Set<number>()
    for (const c of t.cols) for (let i = 0; i < t.n; i++) if (c.kind === 'text' ? !c.text[i] : Number.isNaN(c.num[i])) { cells++; rows.add(i) }
    return { cells, rows: rows.size }
  }, [t])
  const list = (l: Column[]) => l.map(c => c.name).join(', '), kinds = (['num', 'cat'] as const).flatMap(k => { const n = f.filter(c => c.kind === k).length; return n ? `${KIND[k]} ${n}` : [] }).join(', ')
  return (
    <dl className="facts">
      <div><dt>행</dt><dd><b>{t.n.toLocaleString()}개</b></dd></div>
      <div className={gaps.cells ? 'warn' : ''}><dt>결측치</dt><dd>{gaps.cells ? <><b>{gaps.cells.toLocaleString()}개</b> <small>{gaps.rows.toLocaleString()}행에 있음</small></> : '없음'}</dd></div>
      <div title={list(f)}><dt>특성</dt><dd>{f.length ? <><b>{f.length}개</b> <small>{kinds}</small></> : '없음'}</dd></div>
      <div title={y?.name}><dt>목표</dt><dd>{y ? <><b>{y.name}</b> <small>{y.kind === 'cat' ? `범주 ${y.cats.length}개` : '숫자'}</small></> : '없음'}</dd></div>
      <div title={list(meta)}><dt>메타</dt><dd>{meta.length ? <b>{meta.length}개</b> : '없음'}</dd></div>
    </dl>
  )
}
export function TableView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const sel = new Set<number>(s.sel)
  const sort = useState<Sort | null>(null), y = target(t)
  const sorted = !!sort[0] && t.cols.some(c => c.name === sort[0]!.c)
  const tint = useMemo(() => {
    if (!y || !s.tint) return undefined
    const [a, b] = y.kind === 'num' ? extent(y.num) : [0, 0]
    return (i: number) => (Number.isNaN(y.num[i]) ? undefined : y.kind === 'cat' ? paint(y.num[i]) : ramp(b > a ? (y.num[i] - a) / (b - a) : 0.5))
  }, [t, s.tint])
  return (
    <div className="body flush">
      <TableInfo t={t} />
      <div className="options">
        <Check label="숫자를 막대로 보기" on={s.bars} off={!t.cols.some(c => c.kind === 'num')} set={bars => set({ bars })} />
        <Check label={y?.kind === 'num' ? '목표 값으로 색칠' : '목표 범주로 색칠'} on={s.tint && !!y} off={!y} set={tint => set({ tint })} />
        <button className="ghost" aria-label="원래 순서로" title="정렬하기 전의 순서로 되돌리기" disabled={!sorted} onClick={() => sort[1](null)}><ListRestart size={16} /><span>원래 순서로</span></button>
      </div>
      <Grid t={t} selected={sel} onSelect={ids => set({ sel: ids })} bars={s.bars} tint={tint} order={sort} />
      <footer>{sel.size ? <><b>{sel.size.toLocaleString()}행 선택</b><button onClick={() => set({ sel: [] })}>선택 지우기</button></> : <span>행을 누르면 골라서 다음 위젯으로 보낼 수 있어요.</span>}</footer>
    </div>
  )
}

export function SaveView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const name = s.name || t.name.replace(/\.\w+$/, '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    // 엑셀에서 한글이 깨지지 않도록 BOM을 붙인다.
    const r = await download(`${safeName(name)}.csv`, '\ufeff' + toCSV(t), 'text/csv')
    setBusy(false)
    if (r === 'blocked') toast('이 화면에서는 파일 저장이 막혀 있어요. 복사해서 스프레드시트에 붙여 넣어 주세요.')
  }
  const copy = () => navigator.clipboard.writeText(toCSV(t)).then(() => toast('복사했습니다.'), () => toast('브라우저가 복사를 막았습니다.'))
  return (
    <div className="body">
      <label className="field"><span>파일 이름</span><input type="text" value={s.name} placeholder={name} onChange={e => set({ name: e.target.value })} /></label>
      <p className="lead">{t.n.toLocaleString()}행 {t.cols.length}열을 CSV로 저장합니다.</p>
      <div className="row"><button className="cta" disabled={busy} onClick={() => void save()}><Download size={18} />CSV로 저장</button><button className="ghost" onClick={() => void copy()}><Copy size={17} />복사</button></div>
    </div>
  )
}

export function ColumnsView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const out: Table = view.out
  const role = (c: Column) => out.cols.find(o => o.name === c.name)?.role ?? 'skip'
  const all = (r: string) => set({ roles: Object.fromEntries(t.cols.filter(c => c.kind !== 'text' && role(c) !== 'target').map(c => [c.name, r]).concat(t.cols.filter(c => role(c) === 'target').map(c => [c.name, 'target']))) })
  return (
    <div className="body">
      <p className="lead">모델은 <b>특성</b>을 보고 <b>목표</b>를 맞힙니다.</p>
      <RoleList cols={t.cols} role={role} onRole={(n, r) => {
        const roles = { ...s.roles }
        if (r === 'target') for (const k in roles) if (roles[k] === 'target') roles[k] = 'feature'
        set({ roles: { ...roles, [n]: r } })
      }} />
      <div className="row"><button className="ghost" onClick={() => all('feature')}>모두 특성으로</button><button className="ghost" onClick={() => all('skip')}>목표만 남기기</button><button className="ghost" onClick={() => set({ roles: {} })}>처음대로</button></div>
    </div>
  )
}

const MOST = 40
export function RowsView({ id, s, view }: ViewProps) {
  const set = useSet(id)
  const t: Table = view.table
  const conds: Condition[] = s.conds
  const put = (i: number, p: Partial<Condition>) => set({ conds: conds.map((c, k) => (k === i ? { ...c, ...p } : c)) })
  const ops = (c?: Column) => [...(c?.kind === 'num' ? ['>', '≥', '<', '≤', '사이', '=', '≠'] : c?.kind === 'text' ? ['포함', '=', '≠'] : ['=', '≠']).map(o => [o, ({ '=': '같음', '≠': '다름', '>': '보다 큼', '≥': '이상', '<': '보다 작음', '≤': '이하' } as Record<string, string>)[o] ?? o]), ['known', '값이 있음'], ['missing', '비어 있음']]
  const fresh = (n: string): Condition => { const c = t.cols.find(c => c.name === n)!; return { col: n, op: ops(c)[0][0], value: c.kind === 'cat' ? c.cats[0] : '' } }
  // 값을 아직 적지 않은 조건은 계산에서도 건너뛴다.
  const idle = (c: Condition) => { const k = t.cols.find(x => x.name === c.col)?.kind; return !k || (c.op !== 'known' && c.op !== 'missing' && (c.value === '' || (c.op === '사이' && !c.value2))) }
  const skipped = conds.filter(idle).length, used = conds.length - skipped
  const rest = t.cols.filter(c => !conds.some(x => x.col === c.name))
  /** 아직 조건이 없는 열마다 빈 조건을 하나씩 놓는다. 값을 골라야 걸러지므로 더하기만 해서는 행이 줄지 않는다. */
  const addAll = () => {
    set({ conds: [...conds, ...rest.slice(0, MOST).map(c => ({ ...fresh(c.name), value: '' }))] })
    if (rest.length > MOST) toast(`열이 많아 ${MOST}개만 더했어요. 한 번 더 누르면 이어서 더해요.`)
  }
  return (
    <div className="body">
      {conds.length > 1 && <Seg label="조건이 여럿일 때" value={s.any ? 'any' : 'all'} options={[['all', '모두 맞는 행'], ['any', '하나라도 맞는 행']]} onChange={v => set({ any: v === 'any' })} />}
      {!conds.length && <p className="lead">조건이 없어 모든 행이 지나갑니다. 조건을 더해 보세요.</p>}
      <ul className="conds">
        {conds.map((c, i) => {
          const col = t.cols.find(x => x.name === c.col)
          return (
            <li key={i}>
              <select aria-label="열" value={c.col} onChange={e => put(i, fresh(e.target.value))}>{!col && <option>{c.col}</option>}{names(t).map(n => <option key={n}>{n}</option>)}</select>
              <select aria-label="조건" value={c.op} onChange={e => put(i, { op: e.target.value })}>{ops(col).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
              {c.op === 'known' || c.op === 'missing' ? <span /> : col?.kind === 'cat'
                ? <select aria-label="값" value={c.value} onChange={e => put(i, { value: e.target.value })}>{c.value === '' && <option value="">고르기</option>}{col.cats.map(k => <option key={k}>{k}</option>)}</select>
                : c.op === '사이' ? <span className="between"><input aria-label="부터" type="number" step="any" value={c.value} placeholder="부터" onChange={e => put(i, { value: e.target.value })} /><input aria-label="까지" type="number" step="any" value={c.value2 ?? ''} placeholder="까지" onChange={e => put(i, { value2: e.target.value })} /></span>
                : <input aria-label="값" type={col?.kind === 'num' ? 'number' : 'text'} step="any" value={c.value} placeholder="값" onChange={e => put(i, { value: e.target.value })} />}
              <button aria-label="조건 지우기" onClick={() => set({ conds: conds.filter((_, k) => k !== i) })}><X size={17} /></button>
            </li>
          )
        })}
      </ul>
      <div className="row three">
        <button className="ghost" onClick={() => set({ conds: [...conds, fresh(t.cols[0].name)] })}><Plus size={17} />조건 추가</button>
        <button className="ghost" disabled={!rest.length} title="조건이 없는 열마다 빈 조건을 하나씩 더해요" onClick={addAll}><ListPlus size={17} />모든 열 추가</button>
        <button className="ghost" disabled={!conds.length} onClick={() => set({ conds: [] })}><Trash2 size={16} />모두 지우기</button>
      </div>
      <Check label="거른 뒤 남지 않은 범주는 목록에서 빼기" on={s.purge} set={purge => set({ purge })} />
      <div className="sum-up"><div className="split" aria-label={`맞는 행 ${view.match}, 나머지 ${t.n - view.match}`}><i style={{ flexGrow: view.match }} /><i style={{ flexGrow: t.n - view.match }} /></div>
      <p className="lead">{!used ? '지나가는' : s.any && used > 1 ? '하나라도 맞는' : '모든 조건에 맞는'} 행 <b>{view.match.toLocaleString()}</b>개, 나머지 {(t.n - view.match).toLocaleString()}개{skipped > 0 && <small>값을 정하지 않은 조건 {skipped}개는 건너뛰어요.</small>}</p></div>
    </div>
  )
}
