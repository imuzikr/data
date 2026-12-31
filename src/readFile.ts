import { decodeText } from './core/table'

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s)

/** CSV, TSV, 엑셀 파일을 CSV 글자로 바꾼다. */
export async function readData(file: File): Promise<string> {
  const ext = file.name.split('.').pop()!.toLowerCase()
  if (ext === 'xls' || ext === 'cell' || ext === 'hwp' || ext === 'hwpx') throw new Error(`.${ext} 파일은 열 수 없습니다. 엑셀이나 한셀에서 .xlsx 또는 .csv로 저장한 뒤 열어 주세요.`)
  if (ext !== 'xlsx') return decodeText(await file.arrayBuffer())
  const { default: readXlsx } = await import('read-excel-file/browser')
  let sheets
  try { sheets = await readXlsx(file) } catch { throw new Error('엑셀 파일을 읽지 못했습니다. 암호가 걸려 있으면 풀고 다시 저장해 주세요.') }
  const rows = (sheets.find(s => s.data.length > 1) ?? sheets[0])?.data ?? []
  const text = (v: unknown) => (v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v))
  // 첫 줄로 구분자를 정하므로 쉼표를 확실히 알 수 있게 모든 칸을 같은 방식으로 적는다.
  return rows.map(r => r.map(c => quote(text(c).replaceAll('\t', ' '))).join(',')).join('\n')
}
