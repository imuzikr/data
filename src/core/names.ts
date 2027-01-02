/** 위젯의 기본 이름이 바뀌기 전에 저장한 작업에서 번호만 붙은 이름을 새 이름으로 고친다. */
export const renamed = (title: string) => title.replace(/^데이터 표(?=( \(\d+\))?$)/, '데이터 테이블')
/** 같은 이름이 이미 있으면 뒤에 (1), (2)…를 붙인다. 번호가 붙은 이름은 번호를 떼고 다음 빈 번호를 찾는다. */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const base = name.replace(/ \(\d+\)$/, '')
  let i = 1
  while (taken.has(`${base} (${i})`)) i++
  return `${base} (${i})`
}
