import { useEffect, useState } from 'react'
import { ClipboardCopy, ImageDown } from 'lucide-react'
import { safeName, toast, useStore } from '../store'
import { download } from '../storage'
import { Modal } from './Dialogs'
import { snapshot, type Scope } from './snapshot'

export function PictureDialog() {
  const project = useStore(s => s.name)
  const [scope, setScope] = useState<Scope>('all')
  const [named, setNamed] = useState(false)
  const [pic, setPic] = useState<{ blob: Blob; url: string; size: string } | null>(null)
  const [bad, setBad] = useState(false)
  const close = () => useStore.setState({ dialog: null })
  useEffect(() => {
    let live = true, url = ''
    setBad(false)
    setPic(null)
    void snapshot(scope, named ? project.trim() : '').then(async blob => {
      url = URL.createObjectURL(blob)
      const i = new Image()
      i.src = url
      await i.decode()
      if (live) setPic({ blob, url, size: `${i.naturalWidth} × ${i.naturalHeight}` })
    }).catch(() => { if (live) setBad(true) })
    return () => { live = false; if (url) setTimeout(() => URL.revokeObjectURL(url), 1000) }
  }, [scope, named, project])
  const save = async () => {
    const r = await download(`${safeName(project || '분석')}.png`, pic!.blob, 'image/png')
    if (r === 'blocked') toast('이 미리보기에서는 파일로 저장할 수 없습니다.')
    close()
  }
  const copy = async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': pic!.blob })]); toast('그림을 복사했어요. 문서에 붙여 넣으세요.'); close() } catch { toast('그림을 복사하지 못했습니다. 저장을 눌러 주세요.'); close() }
  }
  return (
    <Modal title="그림으로 저장" close={close}>
      <div className="scope" role="radiogroup" aria-label="그림에 담을 범위">
        {([['all', '전체', '화면 밖의 위젯과 메모까지'], ['view', '현재 화면', '지금 보이는 부분만']] as const).map(([k, n, h]) => <button key={k} role="radio" aria-checked={scope === k} onClick={() => setScope(k)}><b>{n}</b><small>{h}</small></button>)}
      </div>
      <div className="preview">{pic ? <img src={pic.url} alt="저장할 그림 미리보기" /> : <p>{bad ? '그림을 만들지 못했습니다. 창을 닫고 다시 해 주세요.' : '그림을 만들고 있어요'}</p>}</div>
      <div className="preview-foot"><label className="tick"><input type="checkbox" checked={named} onChange={e => setNamed(e.target.checked)} />작업 이름 넣기</label><small>{pic ? `PNG · ${pic.size}` : ''}</small></div>
      <div className="acts"><button className="ghost" onClick={close}>취소</button>
        {typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write && <button className="ghost" disabled={!pic} onClick={() => void copy()}><ClipboardCopy size={17} />복사</button>}
        <button className="cta" disabled={!pic} onClick={() => void save()}><ImageDown size={17} />저장</button></div>
    </Modal>
  )
}
