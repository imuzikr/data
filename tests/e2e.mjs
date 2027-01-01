/**
 * 실제 브라우저에서 처음부터 끝까지 눌러 보는 시험.
 * 실행: npm run build && npm run preview -- --port 4199 & 그다음 node tests/e2e.mjs
 * 다른 위치의 크롬을 쓰려면 CHROME=/경로 를 붙인다.
 */
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome' })
const page = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage()
page.setDefaultTimeout(5000)
const problems = []
// 실패하면 그때의 화면과 창, 위젯의 상태를 남긴다.
process.on('uncaughtException', async e => {
  console.error(e)
  try {
    const dir = process.env.SHOTS ?? 'e2e-failure'
    mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: `${dir}/screen.png` })
    const now = await page.evaluate(() => ({
      windows: [...document.querySelectorAll('.win')].map(w => w.getAttribute('aria-label')), dialog: document.querySelector('dialog')?.getAttribute('aria-label') ?? null,
      widgets: [...document.querySelectorAll('.react-flow__node')].map(n => n.innerText.replace(/\n/g, ' | ')), view: document.querySelector('.react-flow__viewport')?.getAttribute('style'),
    }))
    writeFileSync(`${dir}/state.json`, JSON.stringify({ error: String(e), problems, ...now }, null, 2))
    console.error(JSON.stringify(now, null, 2))
  } finally { process.exit(1) }
})
page.on('pageerror', e => problems.push(e.message))
await page.goto(process.env.URL ?? 'http://localhost:4199')

const node = name => page.locator('.react-flow__node').filter({ has: page.locator('strong', { hasText: new RegExp(`^${name}$`) }) })
const says = (name, text) => node(name).locator('small', { hasText: text }).waitFor()
/**
 * 위젯 창을 연다. 작업을 새로 불러온 직후에는 화면 맞춤이 위젯을 옮겨서, 두 번 누르는 사이에 위젯이 달아날 수 있다.
 * 위젯이 제자리에 멈춘 것을 본 다음 누르고, 창이 정말 열렸는지 확인한다.
 */
const still = name => node(name).locator('.ball').evaluate(el => new Promise(ok => {
  let was = '', same = 0
  const look = () => {
    const r = el.getBoundingClientRect(), now = `${r.x},${r.y},${r.width}`
    same = now === was ? same + 1 : 0
    was = now
    same >= 8 ? ok() : requestAnimationFrame(look)
  }
  look()
}))
const open = async name => {
  await node(name).locator('.ball').waitFor()
  await still(name)
  await node(name).locator('.ball').dblclick()
  await page.getByRole('dialog', { name, exact: true }).waitFor()
}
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
await open('산점도')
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
await open('파일')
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
await open('예제 데이터')
await page.locator('.win .cards button', { hasText: '펭귄' }).click()
await close()
await add('결측치 처리', 260, 180)
await link('예제 데이터', '결측치 처리')
await says('결측치 처리', /^빈칸 \d+개 중 \d+개 채움/)
await add('데이터 샘플러', 460, 180)
await link('결측치 처리', '데이터 샘플러')
await says('데이터 샘플러', /^241행 뽑음 · 나머지 103행/)
await open('데이터 샘플러')
assert.equal(await page.locator('.win').getByLabel('항상 같은 결과로 뽑기').isChecked(), false)
assert.equal(await page.locator('.win').getByLabel(/비율 유지하기/).isChecked(), true)
await page.locator('.win').getByRole('radio', { name: /개수로 뽑기/ }).click()
await page.locator('.win input[type=number]').fill('120')
await says('데이터 샘플러', /^120행 뽑음 · 나머지 224행/)
await close()
await add('k-평균 군집화', 460, 380)
await link('결측치 처리', 'k-평균 군집화')
await says('k-평균 군집화', /^3개로 묶음/)
await open('k-평균 군집화')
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
await open('데이터 합치기')
await page.locator('.win').getByRole('radio', { name: /모든 행 남기기/ }).click()
await says('데이터 합치기', /^344행/)
// 같은 위젯에서 아래로 이어 붙이기로 바꾸고 세 번째 데이터도 쌓는다.
await page.locator('.win').getByRole('button', { name: /아래로 이어 붙이기/ }).click()
await says('데이터 합치기', /^464행/)
await page.locator('.head button', { hasText: '출처' }).waitFor()
await close()
await link('예제 데이터', '데이터 합치기')
await says('데이터 합치기', /^808행/)
await open('데이터 합치기')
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

// 산점도 꾸미기: 그림은 바뀌지만 상관계수와 뒤로 보내는 값은 그대로다.
await open('산점도')
await page.getByRole('button', { name: '꾸미기' }).click()
await page.getByLabel('추세선').check()
const rText = () => page.locator('.win text.r').allTextContents()
const ink = () => page.locator('.win .plot canvas').evaluate(c => c.toDataURL())
const r0 = await rText(), i0 = await ink()
for (const [name, v] of [['점 크기', '9'], ['불투명도', '30'], ['흩뿌리기', '5']]) {
  const was = await ink()
  await page.getByLabel(name).fill(v)
  await page.waitForTimeout(60)
  assert.notEqual(await ink(), was, name)
}
assert.deepEqual(await rText(), r0)
await page.waitForTimeout(500)
assert.equal(await page.getByLabel('흩뿌리기').inputValue(), '5')
await page.getByLabel('범주마다 따로').check()
assert.equal((await rText()).length, 3)
await page.getByLabel('범주마다 따로').uncheck()
const plain = await ink()
await page.getByLabel('색 영역').check()
await page.waitForTimeout(150)
assert.notEqual(await ink(), plain)
await page.getByLabel('색 영역').uncheck()
// 확대해도 고른 점과 상관계수는 그대로이고, 끌어서 옮기는 동안에는 점이 골라지지 않는다.
const plotBox = await page.locator('.win .plot').boundingBox()
const mid = [plotBox.x + plotBox.width * 0.6, plotBox.y + plotBox.height * 0.4]
const xTicks = () => page.locator('.win .axes text').allTextContents()
const t0 = await xTicks()
await page.mouse.move(...mid)
await page.mouse.wheel(0, -300)
await page.waitForTimeout(100)
const t1 = await xTicks()
assert.notDeepEqual(t1, t0)
assert.deepEqual(await rText(), r0)
await page.getByRole('button', { name: '끌어서 옮기기' }).click()
await page.mouse.move(...mid); await page.mouse.down(); await page.mouse.move(mid[0] - 90, mid[1] + 40, { steps: 5 }); await page.mouse.up()
await page.waitForTimeout(100)
assert.notDeepEqual(await xTicks(), t1)
assert.equal(await page.locator('.win footer b').count(), 0)
await page.getByRole('button', { name: '그래프 전체 보기' }).click()
assert.deepEqual(await xTicks(), t0)
// 두 손가락 벌리기
await page.getByRole('button', { name: '끌어서 고르기' }).click()
const cdp = await page.context().newCDPSession(page)
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
await touch('touchStart', [[mid[0] - 20, mid[1]]])
await touch('touchStart', [[mid[0] - 20, mid[1]], [mid[0] + 20, mid[1]]])
for (let i = 1; i <= 5; i++) await touch('touchMove', [[mid[0] - 20 - i * 10, mid[1]], [mid[0] + 20 + i * 10, mid[1]]])
await touch('touchEnd', [])
await page.waitForTimeout(150)
assert.notDeepEqual(await xTicks(), t0)
assert.equal(await page.locator('.win footer b').count(), 0)
await page.getByRole('button', { name: '그래프 전체 보기' }).click()
await page.getByRole('button', { name: '처음 모습으로' }).click()
await page.waitForTimeout(400)
assert.equal(await ink(), i0)
await close()

// 위젯 메뉴: 오른쪽 클릭으로 이름을 바꾸고, 복제하고, 연결을 끊고, 제거한다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 60, 180)
await add('데이터 표', 300, 180)
await link('예제 데이터', '데이터 표')
const beads = () => page.locator('.react-flow__node').count()
const choose = async (name, what) => { await node(name).locator('.ball').click({ button: 'right' }); await page.getByRole('menuitem', { name: what }).click() }
await choose('데이터 표', '이름 변경')
await page.getByLabel('위젯 새 이름').fill('우리 반 표')
await page.keyboard.press('Enter')
await node('우리 반 표').waitFor()
await page.keyboard.press('F2')
await page.getByLabel('위젯 새 이름').fill('버릴 이름')
await page.keyboard.press('Escape')
await node('우리 반 표').waitFor()
await choose('우리 반 표', '복제')
assert.equal(await beads(), 3)
await node('우리 반 표 \\(1\\)').waitFor()
await page.keyboard.press('Control+z')
await node('우리 반 표').locator('.ball').click({ button: 'right' })
await page.keyboard.press('Delete')
assert.equal(await beads(), 1)
assert.equal(await page.locator('.node-menu').count(), 0)
await page.keyboard.press('Control+z')
await page.locator('.react-flow__edge').waitFor({ state: 'attached' })
await choose('우리 반 표', '연결 끊기')
assert.equal(await page.locator('.react-flow__edge').count(), 0)
await page.keyboard.press('Control+z')
await choose('우리 반 표', '열기')
await close()
await choose('우리 반 표', '제거')
assert.equal(await beads(), 1)
await page.keyboard.press('Control+z')
assert.equal(await beads(), 2)
await page.locator('.react-flow__edge').waitFor({ state: 'attached' })
// 오른쪽 버튼으로 끌다가 놓으면 메뉴가 열리지 않고, 여러 개를 고르면 한꺼번에 제거한다.
const k0 = await at('예제 데이터')
await page.mouse.move(k0.x + 20, k0.y + 200); await page.mouse.down({ button: 'right' }); await page.mouse.move(k0.x + 60, k0.y + 200, { steps: 4 }); await page.mouse.up({ button: 'right' })
assert.equal(await page.locator('.node-menu').count(), 0)
await page.keyboard.press('Escape')
await node('예제 데이터').locator('.ball').click()
await node('우리 반 표').locator('.ball').click({ modifiers: ['Control'] })
await choose('우리 반 표', '제거 2개')
assert.equal(await beads(), 0)
await page.getByRole('button', { name: '되돌리기' }).click()
// 같은 위젯을 더 놓으면 번호가 붙는다.
await add('예제 데이터', 60, 400)
await node('예제 데이터 \\(1\\)').waitFor()
await page.keyboard.press('Control+z')
// 손가락으로 길게 누르기
const fp = await at('예제 데이터')
await touch('touchStart', [[fp.x, fp.y]])
await page.waitForTimeout(700)
await touch('touchEnd', [])
await page.getByRole('menu', { name: '위젯 메뉴' }).waitFor()
assert.equal(await page.locator('.win').count(), 0)
await page.keyboard.press('Escape')
assert.equal(await page.locator('.node-menu').count(), 0)

// 예측 표: 모델마다 한 칸에 확률과 답이 모이고 옆에 오차가 나온다.
await page.getByRole('button', { name: '예제', exact: true }).click()
await page.locator('.drop li button', { hasText: '학습용과 시험용' }).click()
// 뽑을 때마다 결과가 달라지므로 시험에서는 고정한다.
await open('데이터 샘플러')
await page.locator('.win').getByLabel('항상 같은 결과로 뽑기').check()
await close()
await says('예측', /행 예측/)
await open('예측')
await page.locator('.tr .pred', { hasText: /^\d\.\d\d : \d\.\d\d : \d\.\d\d → .+/ }).first().waitFor()
assert.equal(await page.locator('.head .pred').count(), 2)
assert.equal(await page.locator('.head .miss').count(), 2)
// 오차 내림차순이면 틀린 행이 맨 위에 온다.
await page.locator('.head .miss').last().click(); await page.locator('.head .miss').last().click()
assert.equal(await page.locator('.tr:not(.head)').first().locator('.miss .bad').count() > 0, true)
// 줄마다 열의 위치가 같아야 한다.
assert.equal(new Set(await page.locator('.tr').evaluateAll(l => l.map(r => Math.round(r.children[4].getBoundingClientRect().left)))).size, 1)
await close()

// 새 모델 네 가지를 함께 평가하고, 주성분을 산점도로 본다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 40, 200)
await add('모델 평가', 480, 200)
await link('예제 데이터', '모델 평가')
for (const [i, n] of ['랜덤 포레스트', '나이브 베이즈', 'SVM', '신경망'].entries()) { await add(n, 260, 20 + i * 125); await link(n, '모델 평가') }
await says('모델 평가', /^최고 정확도 9\d/)
await open('모델 평가')
await page.locator('.scores tbody tr').nth(3).waitFor()
await close()
for (const [n, shows] of [['랜덤 포레스트', '특성 중요도'], ['나이브 베이즈', '특성을 보기 전의 확률'], ['SVM', '서포트 벡터'], ['신경망', '틀린 정도']]) {
  await link('예제 데이터', n)
  await says(n, /학습|서포트 벡터/)
  await open(n)
  await page.locator('.win').getByText(shows).first().waitFor()
  await close()
}
await add('주성분 분석', 40, 420)
await link('예제 데이터', '주성분 분석')
await says('주성분 분석', /^4개를 2개로 · 정보 96% 유지/)
await add('산점도', 480, 420)
await link('주성분 분석', '산점도')
await says('산점도', /150행/)

// 새 위젯 열두 개가 모두 계산되고 창이 열린다.
const N = [], E = []
const put = (id, type, settings = {}) => N.push({ id, type, x: 300 * (N.length % 5), y: 130 * Math.floor(N.length / 5), settings })
const tie = (from, to, out = 'data', into = 'data') => E.push({ id: `${from}-${to}-${into}`, from, out, to, in: into })
put('d', 'dataset', { id: 'penguins' })
for (const k of ['stats', 'bar', 'line', 'violin', 'heatmap', 'silhouette', 'continuize', 'discretize', 'groupby', 'formula', 'logistic', 'test', 'importance']) { put(k, k); tie('d', k) }
put('roc', 'roc'); tie('logistic', 'test', 'learner', 'learner'); tie('test', 'roc', 'eval', 'eval'); tie('logistic', 'importance', 'model', 'model')
await page.locator('input[type=file]').first().setInputFiles({ name: 'twelve.dstudio', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ v: 1, name: '열둘', nodes: N, edges: E })) })
await says('ROC 곡선', /^AUC 0\.9|^AUC 1/)
await says('속성 중요도', /^가장 중요: 부리 길이/)
await says('묶어서 계산', /^3개 집단/)
for (const [name, sel] of [['열 통계', '.spark rect'], ['막대그래프', '.bar rect'], ['꺾은선그래프', '.plot path'], ['바이올린 그림', '.plot path'], ['히트맵', '.plot canvas'], ['실루엣 그림', '.plot path'], ['ROC 곡선', '.plot circle'], ['속성 중요도', '.weighs i'], ['범주를 숫자로', '.fills select'], ['구간 나누기', '.cuts ol li'], ['묶어서 계산', '.grid .tr']]) {
  await open(name)
  await page.locator(`.win ${sel}`).first().waitFor({ state: 'attached' })
  await close()
}
// 단추로 식을 만들면 새 열이 생기고, 잘못 쓰면 까닭을 알려 준다.
await open('계산 열 만들기')
const expr = page.getByLabel('식', { exact: true })
await page.locator('.win .chips button', { hasText: '몸무게(g)' }).click()
await page.locator('.win .chips button', { hasText: '÷' }).click()
await page.locator('.win .warn').waitFor()
await expr.press('End')
await expr.pressSequentially('1000')
await says('계산 열 만들기', /^새 열 1개/)
assert.equal(await expr.inputValue(), '[몸무게(g)] / 1000')
await close()

// 믿을 수 없는 점수와 예측은 멈추고 까닭을 알린다.
await page.locator('input[type=file]').first().setInputFiles(new URL('./review.dstudio', import.meta.url).pathname)
await says('혼동 행렬', /앞 위젯을 확인/)
await says('② 예측값', /열을 찾지 못했어요/)
await open('① 평가 행 수')
await page.locator('.ask', { hasText: '시험 데이터 3행 중 1행의 정답 C는 학습 데이터에 없어요' }).waitFor()
assert.equal(await page.locator('.win .scores').count(), 0)
await page.getByRole('button', { name: '나머지 2행만 평가하기' }).click()
await page.locator('.ask.mild', { hasText: '3행 중 2행만 평가했어요' }).waitFor()
await says('혼동 행렬', /^틀린 예측 0개 · 3행 중 2행/)
await close()

// 학습기만 내보내는 모델은 아직 배우지 않은 것으로 보이고, 데이터를 이으면 배운 것으로 바뀐다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 60, 380)
await add('k-최근접 이웃', 260, 380)
const tile = name => node(name).locator('img').getAttribute('data-state')
await says('k-최근접 이웃', /^학습기 준비$/)
assert.equal(await tile('k-최근접 이웃'), 'waiting')
await node('k-최근접 이웃').getByLabel('학습기 준비').waitFor()
await link('예제 데이터', 'k-최근접 이웃')
await says('k-최근접 이웃', /^150행으로 학습/)
assert.equal(await tile('k-최근접 이웃'), 'ready')
await page.keyboard.press('Control+z')
await says('k-최근접 이웃', /^학습기 준비$/)

// 저장할 때 데이터를 넣을지 고른다. 과정만 담은 파일에서는 데이터를 다시 골라야 하고, 정해 둔 목표는 남는다.
const saved = async pick => {
  await page.getByRole('button', { name: '저장', exact: true }).click()
  const box = page.getByRole('dialog', { name: '데이터도 함께 저장할까요?' })
  await box.getByRole('radio', { name: pick }).click()
  const [got] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: '저장' }).click()])
  await box.waitFor({ state: 'detached' })
  return readFileSync(await got.path(), 'utf8')
}
const chooser = page.locator('input[type=file][accept^=".dstudio"]')
await chooser.setInputFiles(new URL('./review.dstudio', import.meta.url).pathname)
await says('학습용 A·B', /^4행/)
assert.equal(JSON.parse(await saved('데이터 포함')).files.length, 3)
const bare = await saved('분석 과정만')
assert.ok(!bare.includes('1,A') && !bare.includes('review_train') && JSON.parse(bare).files.length === 0)
await chooser.setInputFiles({ name: 'bare.dstudio', mimeType: 'application/json', buffer: Buffer.from(bare) })
await says('학습용 A·B', /^"train.csv" 파일을 다시 골라/)
await open('학습용 A·B')
await page.locator('.win input[type=file]').setInputFiles({ name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from('x,class\n1,A\n2,A\n9,B\n10,B') })
await says('이웃 1개', /^4행으로 학습/)
await close()

// 공용 기기에서 지우기: 취소하면 그대로, 지우면 새로고침해도 돌아오지 않는다.
const more = async () => { await page.getByRole('button', { name: '더 보기' }).click(); await page.getByRole('button', { name: /이 기기에서 작업 지우기/ }).click() }
const wipeBox = page.getByRole('dialog', { name: '이 기기에서 작업을 지울까요?' })
await more()
await wipeBox.getByRole('button', { name: '취소' }).click()
assert.equal(await page.locator('.react-flow__node').count(), 7)
await more()
await page.evaluate(() => localStorage.setItem('other-app', '1'))
await wipeBox.getByRole('button', { name: '모두 지우기' }).click()
await page.locator('.toast', { hasText: '이 기기에서 작업을 지웠어요' }).waitFor()
assert.equal(await page.locator('.react-flow__node').count(), 0)
assert.ok(await page.getByRole('button', { name: '되돌리기' }).isDisabled())
await page.waitForTimeout(1300)
const left = () => page.evaluate(() => new Promise(ok => { const r = indexedDB.open('ieum', 1); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').getAll(); q.onsuccess = () => { r.result.close(); ok([q.result.length, localStorage.getItem('ieum.project.v1'), localStorage.getItem('other-app')]) } } }))
assert.deepEqual(await left(), [0, null, '1'])
await page.reload()
await says('모델 평가', /^최고 정확도 9\d/)
assert.equal(await page.locator('.react-flow__node strong', { hasText: '학습용 A·B' }).count(), 0)

// 빈 곳을 누르면 열린 창이 모두 닫힌다. 위젯을 누르거나 빈 곳을 끌 때는 그대로다.
await page.getByRole('button', { name: '새로' }).click()
await add('예제 데이터', 60, 380)
await add('파일', 260, 380)
await open('예제 데이터')
await open('파일')
const wins = page.locator('.win'), empty = await pane.boundingBox()
const corner = { x: empty.x + 24, y: empty.y + 24 }
await wins.nth(1).waitFor()
await node('예제 데이터').click()
await drag(corner, { x: corner.x + 90, y: corner.y + 60 })
await page.mouse.move(corner.x, corner.y); await page.mouse.down({ button: 'right' }); await page.mouse.move(corner.x + 20, corner.y + 30, { steps: 4 }); await page.mouse.up({ button: 'right' })
await page.waitForTimeout(150)
assert.equal(await wins.count(), 2)
await page.mouse.click(corner.x, corner.y)
await wins.first().waitFor({ state: 'detached' })
assert.equal(await wins.count(), 0)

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
