import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Save, Trash2 } from 'lucide-react'
import { PictureDialog } from './PictureDialog'
import { dataInUse, saveProject, toast, useStore, wipe } from '../store'

const show = (dialog: 'save' | 'wipe' | null, thenWipe = false) => useStore.setState({ dialog, thenWipe })

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current!.showModal() }, [])
  return (
    <dialog className="modal" ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); close() }} onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === ref.current) close() }}>
      <div><h2>{title}</h2>{children}</div>
    </dialog>
  )
}
const Names = ({ list }: { list: string[] }) => <ul className="names">{list.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}{list.length > 6 && <li>그 밖에 {list.length - 6}개</li>}</ul>

function SaveDialog() {
  const [data, setData] = useState(true)
  const back = useStore(s => s.thenWipe)
  const close = () => show(back ? 'wipe' : null)
  const files = dataInUse().map(f => f.name)
  return (
    <Modal title="데이터도 함께 저장할까요?" close={close}>
      <div className="choices" role="radiogroup" aria-label="저장할 내용">
        <div className={data ? 'on' : ''}><button role="radio" aria-checked={data} onClick={() => setData(true)}><i /><b>데이터 포함</b><small>다른 기기에서도 바로 열려요</small></button>
          {data && <div className="sub"><p>데이터 파일 {files.length}개가 통째로 들어갑니다.</p><Names list={files} /><p className="warn">[열 선택]으로 뺀 이름이나 학번 같은 열도 파일 안에 그대로 남아요. 다른 사람에게 보낼 때 확인하세요.</p></div>}</div>
        <div className={data ? '' : 'on'}><button role="radio" aria-checked={!data} onClick={() => setData(false)}><i /><b>분석 과정만</b><small>위젯, 연결선, 설정, 메모만 담아요</small></button>
          {!data && <div className="sub"><p>열어 본 사람이 데이터 파일을 직접 다시 골라야 합니다.</p><p className="warn">데이터 파일의 이름, 열 이름, 조건에 쓴 값, 계산식, 위젯 이름, 메모는 남습니다. 개인정보가 있는지 확인하세요.</p></div>}</div>
      </div>
      <div className="acts"><button className="ghost" onClick={close}>취소</button><button className="cta" onClick={() => { void saveProject(data); close() }}><Save size={17} />저장</button></div>
    </Modal>
  )
}

function WipeDialog() {
  const count = useStore(s => s.nodes.length), memos = useStore(s => s.notes.length)
  const files = dataInUse().map(f => f.name)
  const [busy, setBusy] = useState(false)
  return (
    <Modal title="이 기기에서 작업을 지울까요?" close={() => show(null)}>
      <p>여러 사람이 쓰는 기기라면, 다 쓴 뒤에 지우세요. 지우면 <b>되돌릴 수 없어요.</b></p>
      <dl>
        <dt>지우는 것</dt><dd>지금 작업(위젯 {count}개{memos > 0 && `, 메모 ${memos}개`}), 불러온 데이터 파일, 되돌리기 기록. 다른 탭에 열린 데이터 스튜디오의 작업도 지웁니다.{files.length > 0 && <Names list={files} />}</dd>
        <dt>남는 것</dt><dd>내려받은 파일과 다른 사이트의 자료. 내려받은 작업 파일은 기기의 다운로드 폴더에서 따로 지워 주세요.</dd>
      </dl>
      <div className="acts"><button className="ghost first" onClick={() => { if (files.length) show('save', true); else void saveProject() }}><Save size={17} />먼저 파일로 저장</button>
        <button className="ghost" onClick={() => show(null)}>취소</button><button className="cta danger" disabled={busy} onClick={() => { setBusy(true); void wipe() }}><Trash2 size={17} />모두 지우기</button></div>
    </Modal>
  )
}

export function Dialogs() {
  const d = useStore(s => s.dialog)
  return d === 'save' ? <SaveDialog /> : d === 'wipe' ? <WipeDialog /> : d === 'picture' ? <PictureDialog /> : null
}
/** 데이터 파일이 들어갈 때만 묻는다. 예제 데이터만 쓴 작업은 바로 저장한다. */
export const askSave = () => { if (useStore.getState().dialog) return; if (dataInUse().length) show('save'); else void saveProject() }
/** 그릴 것이 있을 때만 연다. */
export const askPicture = () => { const s = useStore.getState(); if (s.nodes.length + s.notes.length) useStore.setState({ dialog: 'picture' }); else toast('캔버스가 비어 있어요. 위젯이나 메모를 먼저 놓아 주세요.') }
export const askWipe = () => show('wipe')
