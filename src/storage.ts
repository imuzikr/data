/** 워크플로는 localStorage에, 열어 본 파일은 IndexedDB에 둔다. 저장이 막힌 환경에서도 앱은 동작한다. */
export interface StoredFile { id: string; name: string; text: string }

/* 'ieum'은 처음 이름이다. 바꾸면 이미 저장된 작업을 잃으므로 저장소 이름은 그대로 둔다. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('ieum', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' })
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
})
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await open()
    return await new Promise((ok, no) => {
      const r = f(db.transaction('files', mode).objectStore('files'))
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
  } catch { return undefined }
}
export const putFile = (f: StoredFile) => tx('readwrite', s => s.put(f))
export const allFiles = async () => (await tx<StoredFile[]>('readonly', s => s.getAll())) ?? []
export const dropFile = (id: string) => tx('readwrite', s => s.delete(id))

const KEY = 'ieum.project.v1'
export const loadLocal = (): string | null => { try { return localStorage.getItem(KEY) } catch { return null } }
export const saveLocal = (v: string): boolean => { try { localStorage.setItem(KEY, v); return true } catch { return false } }

const FOLDED = 'ieum.folded.v1'
export const loadFolded = (): string[] => { try { const v = JSON.parse(localStorage.getItem(FOLDED) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
export const saveFolded = (ids: string[]) => { try { localStorage.setItem(FOLDED, JSON.stringify(ids)) } catch { /* 저장이 막혀 있으면 이번 화면에서만 접힌다 */ } }

/* 미리보기 화면(claude.ai)에서는 브라우저의 내려받기가 막혀 있어 제공되는 기능을 대신 쓴다. */
const hosted: { use(n: string): Promise<any> } | undefined = (window as any).claude
const hostSave = hosted?.use ? hosted.use('downloads').catch(() => null) : null

export async function download(filename: string, data: string, type: string): Promise<'ok' | 'cancel' | 'blocked'> {
  if (hostSave) {
    const d = await Promise.race([hostSave, new Promise<null>(r => setTimeout(() => r(null), 4000))])
    if (!d) return 'blocked'
    try { await d.save({ filename, data: new Blob([data], { type }) }); return 'ok' } catch { return 'cancel' }
  }
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'ok'
}
