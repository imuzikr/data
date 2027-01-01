import { expect, test } from 'vitest'
import { uniqueName } from '../src/core/names'

test('같은 이름에는 빈 번호를 차례로 붙인다', () => {
  expect(uniqueName('파일', new Set())).toBe('파일')
  expect(uniqueName('파일', new Set(['파일']))).toBe('파일 (1)')
  expect(uniqueName('파일 (1)', new Set(['파일', '파일 (1)']))).toBe('파일 (2)')
  expect(uniqueName('파일', new Set(['파일', '파일 (2)']))).toBe('파일 (1)')
})
