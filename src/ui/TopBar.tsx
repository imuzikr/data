import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, FilePlus2, FolderOpen, Redo2, Save, Undo2, CircleStop } from 'lucide-react'
import { EXAMPLES } from '../examples'
import { loadExample, newProject, openProject, redo, saveProject, setName, stopCompute, undo, useStore } from '../store'

export function TopBar() {
  const { name, past, future, busy, saved } = useStore()
  const [open, setOpen] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', off)
    addEventListener('keydown', off)
    return () => { removeEventListener('pointerdown', off); removeEventListener('keydown', off) }
  }, [open])
  return (
    <header className="top">
      <h1 aria-label="데이터 스튜디오">
        <svg width="34" height="26" viewBox="0 0 34 26" aria-hidden="true">
          <path d="M8 18C17 18 17 8 26 8" fill="none" stroke="#fff" strokeWidth="2.6" />
          <circle cx="8" cy="18" r="6" fill="#ff6b57" /><circle cx="26" cy="8" r="6" fill="#58a6f5" />
        </svg>
        <span>데이터 스튜디오</span>
      </h1>
      <input className="project" aria-label="작업 이름" value={name} onChange={e => setName(e.target.value)} spellCheck={false} />
      <span className="saved">{busy ? '계산 중' : saved ? '이 브라우저에 저장됨' : ''}</span>
      {busy && <button className="stop" onClick={stopCompute}><CircleStop size={17} />멈추기</button>}
      <nav>
        <button onClick={undo} disabled={!past.length} aria-label="되돌리기" title="되돌리기 (Ctrl+Z)"><Undo2 size={19} /></button>
        <button onClick={redo} disabled={!future.length} aria-label="다시 하기" title="다시 하기 (Ctrl+Shift+Z)"><Redo2 size={19} /></button>
        <i />
        <div className="drop" ref={menu}>
          <button aria-label="예제" onClick={() => setOpen(!open)} aria-expanded={open}><BookOpen size={18} /><span>예제</span><ChevronDown size={15} /></button>
          {open && (
            <ul>
              {EXAMPLES.map((x, i) => <li key={x.name}><button onClick={() => { loadExample(i); setOpen(false) }}><b>{x.name}</b><small>{x.about}</small></button></li>)}
            </ul>
          )}
        </div>
        <button aria-label="새로" onClick={newProject} title="빈 캔버스에서 시작"><FilePlus2 size={18} /><span>새로</span></button>
        <button aria-label="열기" onClick={() => file.current!.click()} title="저장한 작업 열기"><FolderOpen size={18} /><span>열기</span></button>
        <button aria-label="저장" className="main" onClick={() => void saveProject()} title="파일로 저장 (Ctrl+S)"><Save size={18} /><span>저장</span></button>
        <input ref={file} type="file" accept=".dstudio,.ieum,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void openProject(f); e.target.value = '' }} />
      </nav>
    </header>
  )
}
