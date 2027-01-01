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

// 빈 곳을 끌면 캔버스는 그대로 있고 여러 위젯이 골라지며, 함께 움직인다.
const view = () => page.locator('.react-flow__viewport').getAttribute('style')
const at = async name => { const r = await node(name).locator('.ball').boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
const drag = async (a, b) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up() }
const before = await view(), top = await at('로지스틱 회귀'), low = await at('결정 트리')
await drag({ x: top.x - 90, y: top.y - 60 }, { x: low.x + 70, y: low.y + 40 })
assert.deepEqual((await page.locator('.bead.sel strong').allInnerTexts()).sort(), ['결정 트리', '로지스틱 회귀'])
assert.equal(await view(), before)
await drag(top, { x: top.x + 60, y: top.y })
assert.ok((await at('결정 트리')).x > low.x + 40)
await page.keyboard.press('Control+z')

// 오른쪽 버튼은 끌면 캔버스를 옮기고, 그냥 누르면 위젯 찾기를 연다.
const spot = { x: 1200, y: 640 }
await page.mouse.move(spot.x, spot.y)
await page.mouse.down({ button: 'right' })
await page.mouse.move(spot.x - 60, spot.y - 40, { steps: 6 })
await page.mouse.up({ button: 'right' })
assert.notEqual(await view(), before)
assert.equal(await page.locator('.menu').count(), 0)
await page.mouse.click(spot.x, spot.y, { button: 'right' })
await page.locator('.menu').waitFor()
await page.keyboard.press('Escape')

// 분류를 접으면 새로 고쳐도 접혀 있고, 찾을 때는 접힌 위젯도 나온다.
const group = page.locator('.shelf h2 button', { hasText: '모델' })
const tree = page.locator('.shelf section > div button', { hasText: '결정 트리' })
await group.click()
await page.reload()
await says('모델 평가', /^최고 정확도/)
assert.equal(await tree.count(), 0)
await page.getByLabel('위젯 찾기').fill('결정')
await tree.waitFor()
await page.getByLabel('위젯 찾기').fill('')
await group.click()
await tree.waitFor()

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

// 나누고 합치고 채우고 묶는 위젯이 창에서 바꾼 설정대로 동작한다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 60, 180)
await node('예제 데이터').dblclick()
await page.locator('.win .cards button', { hasText: '펭귄' }).click()
await close()
await add('결측치 처리', 260, 180)
await link('예제 데이터', '결측치 처리')
await says('결측치 처리', /^빈칸 \d+개 중 \d+개 채움/)
await add('데이터 샘플러', 460, 180)
await link('결측치 처리', '데이터 샘플러')
await says('데이터 샘플러', /^241행 뽑음 · 나머지 103행/)
await node('데이터 샘플러').dblclick()
await page.locator('.win').getByRole('radio', { name: /개수로 뽑기/ }).click()
await page.locator('.win input[type=number]').fill('120')
await says('데이터 샘플러', /^120행 뽑음 · 나머지 224행/)
await close()
await add('k-평균 군집화', 460, 380)
await link('결측치 처리', 'k-평균 군집화')
await says('k-평균 군집화', /^3개로 묶음/)
await node('k-평균 군집화').dblclick()
await page.locator('.win').getByRole('button', { name: '알맞은 수 찾기' }).click()
await page.locator('.win .kscore li').nth(6).waitFor()
await close()
await add('상관관계', 260, 420)
await link('예제 데이터', '상관관계')
await says('상관관계', /^가장 강한 관계 0\.87/)
await add('데이터 합치기', 680, 180)
await link('데이터 샘플러', '데이터 합치기')
await link('k-평균 군집화', '데이터 합치기')
await says('데이터 합치기', /^120행/)
await node('데이터 합치기').dblclick()
await page.locator('.win').getByRole('radio', { name: /모든 행 남기기/ }).click()
await says('데이터 합치기', /^344행/)
await close()

// 연결선은 무엇이 얼마나 흐르는지, 비어 있으면 할 일을 알려 준다. 위젯 그림은 데이터가 준비되면 바뀐다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 60, 180)
await add('산점도', 260, 180)
await add('데이터 표', 480, 180)
await link('예제 데이터', '산점도')
await link('산점도', '데이터 표')
await page.getByRole('button', { name: '선택한 데이터, 점을 골라 주세요' }).hover()
await page.locator('.flowtip', { hasText: '점을 골라 주세요' }).waitFor()
await page.getByRole('button', { name: '선택한 데이터, 점을 골라 주세요' }).click()
assert.equal(await node('데이터 표').locator('img').getAttribute('data-state'), 'waiting')
await page.locator('.pop button', { hasText: '전체 데이터' }).click()
await page.getByRole('button', { name: '전체 데이터, 150행' }).waitFor()
await node('데이터 표').locator('img[data-state=ready]').waitFor()
assert.ok(await page.locator('img.ds-widget').evaluateAll(l => l.every(i => i.complete && i.naturalWidth > 0)))

// 어두운 화면을 쓰는 휴대전화에서도 캔버스는 희고, 위젯 단추는 위젯 상자가 열리는 왼쪽에 있다.
await page.emulateMedia({ colorScheme: 'dark' })
await page.setViewportSize({ width: 719, height: 330 })
assert.equal(await page.locator('.react-flow').evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)')
const opener = await page.locator('.palette-open').boundingBox(), tools = await page.locator('.zoom').boundingBox()
assert.ok(opener.x + opener.width < tools.x)
await page.locator('.palette-open').click()
await page.getByLabel('위젯 찾기').fill('산점')
await page.getByRole('button', { name: '검색어 지우기' }).click()
assert.equal(await page.getByLabel('위젯 찾기').inputValue(), '')
await page.getByRole('button', { name: '위젯 목록 닫기' }).click()
await page.locator('.palette').waitFor({ state: 'hidden' })
await page.locator('.palette-open').click()
await page.mouse.click(600, 200)
await page.locator('.palette').waitFor({ state: 'hidden' })
assert.deepEqual(problems, [])
await browser.close()
console.log('통과')
