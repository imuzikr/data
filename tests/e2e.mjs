/**
 * 실제 브라우저에서 처음부터 끝까지 눌러 보는 시험.
 * 실행: npm run build && npm run preview -- --port 4199 & 그다음 node tests/e2e.mjs
 * 다른 위치의 크롬을 쓰려면 CHROME=/경로 를 붙인다.
 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' })
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
page.setDefaultTimeout(5000)
const problems = []
page.on('pageerror', e => problems.push(e.message))
await page.goto(process.env.URL ?? 'http://localhost:4199')

const node = name => page.locator('.react-flow__node').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) })
const says = (name, text) => node(name).locator('small', { hasText: text }).waitFor()
const close = () => page.locator('.win header button').last().click()
const pane = page.locator('.react-flow__pane')
const add = (name, x, y) => page.locator('.shelf button', { hasText: new RegExp(`^${name}$`) }).dragTo(pane, { targetPosition: { x, y } })
const link = async (a, b) => {
  const h = await node(a).locator('.react-flow__handle-right').boundingBox()
  const g = await node(b).locator('.ball').boundingBox()
  await page.mouse.move(h.x + 18, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(g.x + 32, g.y + 32, { steps: 6 })
  await page.mouse.up()
}

// 처음 열면 붓꽃 예제가 끝까지 계산된다.
await says('모델 평가', /^최고 정확도 9\d/)
await says('혼동 행렬', /틀린 예측/)

// 산점도에서 고른 점이 다음 표로 전달되고, 되돌릴 수 있다.
await node('산점도').dblclick()
const plot = await page.locator('.plot').boundingBox()
await page.mouse.move(plot.x + 58, plot.y + plot.height - 120)
await page.mouse.down()
await page.mouse.move(plot.x + 220, plot.y + plot.height - 46, { steps: 4 })
await page.mouse.up()
await says('데이터 표', /^50행/)
await close()
await page.keyboard.press('Control+z')
await says('데이터 표', /선택한 데이터가 없어요/)

// 빈 캔버스에서 직접 만든다. 이을 수 없으면 이유를 알려 준다.
await page.getByRole('button', { name: '새로' }).click()
await add('파일', 120, 200)
await node('파일').dblclick()
const rows = Array.from({ length: 40 }, (_, i) => `학생${i},${150 + i},${i % 2 ? '1반' : '2반'},${40 + i * 0.7 + (i % 3)}`)
await page.locator('.win input[type=file]').setInputFiles({ name: '반.csv', mimeType: 'text/csv', buffer: Buffer.from(['이름,키,반,몸무게', ...rows].join('\n')) })
await says('파일', /^40행 · 4열/)
await page.locator('.roles li', { hasText: '몸무게' }).getByRole('button', { name: '목표' }).click()
await close()
await add('트리 보기', 700, 420)
await link('파일', '트리 보기')
await page.locator('.toast', { hasText: '학습된 모델이 필요한데, 파일은 데이터를 보내요' }).waitFor()
await add('결정 트리', 420, 420)
await link('파일', '결정 트리')
await link('결정 트리', '트리 보기')
await says('트리 보기', /^잎 \d/)
await add('모델 평가', 700, 150)
await link('파일', '모델 평가')
await link('결정 트리', '모델 평가')
await says('모델 평가', /^R²/)

// 새로 고쳐도 열어 둔 파일까지 그대로다.
await page.waitForTimeout(300)
await page.reload()
await says('모델 평가', /^R²/)
assert.deepEqual(problems, [])
await browser.close()
console.log('통과')
