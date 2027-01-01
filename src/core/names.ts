/** 같은 이름이 이미 있으면 뒤에 (1), (2)…를 붙인다. 번호가 붙은 이름은 번호를 떼고 다음 빈 번호를 찾는다. */
export function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name
  const base = name.replace(/ \(\d+\)$/, '')
  let i = 1
  while (taken.has(`${base} (${i})`)) i++
  return `${base} (${i})`
}
