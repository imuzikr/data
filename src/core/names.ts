/** 위젯의 예전 기본 이름과 지금 이름 */
const NOW: Record<string, string> = {
  '데이터 표': '데이터 테이블',
  '범주를 숫자로': '범주 인코딩 (Continuize)',
  '묶어서 계산': '그룹별 집계 (Group by)',
  '계산 열 만들기': '수식',
  '점 찍어 데이터 만들기': '데이터 그리기',
  '데이터 직접 입력': '데이터 입력',
  '바이올린 그림': '바이올린 플롯',
  '실루엣 그림': '실루엣 플롯',
}
/** 이름을 바꾸기 전에 저장한 작업에서, 기본 이름에 번호만 붙은 것을 새 이름으로 고친다. 직접 지은 이름은 두고 번호는 지킨다. */
export function renamed(title: string): string {
  const [, base, no] = /^(.*?)( \(\d+\))?$/s.exec(title)!
  return Object.hasOwn(NOW, base) ? NOW[base] + (no ?? '') : title
}
/** 같은 이름이 이미 있으면 뒤에 (1), (2)…를 붙인다. 번호가 붙은 이름은 번호를 떼고 다음 빈 번호를 찾는다. */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const base = name.replace(/ \(\d+\)$/, '')
  let i = 1
  while (taken.has(`${base} (${i})`)) i++
  return `${base} (${i})`
}
