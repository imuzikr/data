import { expect, test } from 'vitest'
import { freshSettings } from '../src/engine/widgets'

test('데이터 샘플러는 70%, 비율 유지로 시작하고 놓을 때마다 다르게 뽑는다', () => {
  const a = freshSettings('sampler'), b = freshSettings('sampler')
  expect(a).toMatchObject({ mode: 'pct', pct: 70, fixed: false, stratify: true })
  expect(a.seed).not.toBe(b.seed)
})
