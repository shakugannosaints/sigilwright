// Real touch capture regression on the isolated research UI (no player saves).
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:4217'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/research-touch')
const caseIndex = Number(process.env.RESEARCH_CASE ?? 0)
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const browser = await chromium.launch({ channel: 'msedge', headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--mute-audio'] })
const report = { caseIndex, checks: [], events: [], errors: [] }
const check = (name, ok) => { assert.ok(ok, name); report.checks.push(name); console.log('PASS ' + name) }
let page
try {
  const context = await browser.newContext({ viewport: { width: caseIndex === 2 ? 900 : 430, height: 1000 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  await silenceBrowserContext(context)
  page = await context.newPage()
  page.on('pageerror', e => report.errors.push(e.message))
  await page.goto(`${base}/tests/fixtures/codex-mobile.html`)
  await page.locator('.cx-research-canvas .cx-node').first().waitFor()
  if (caseIndex) await page.locator('.fixture-tools button').nth(caseIndex).click()
  await page.waitForTimeout(400)
  await page.evaluate(async () => { const { openSheet } = await import('/src/ui/kit/MobileSheet.tsx'); openSheet('codex', null) })
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.touchEvents = []
    const frame = document.querySelector('.cx-research-canvas')
    for (const type of ['gotpointercapture', 'lostpointercapture', 'pointerdown', 'pointerup', 'pointercancel']) {
      frame.addEventListener(type, e => window.touchEvents.push({ type, id: e.pointerId, target: e.target.className, dragging: frame.classList.contains('grabbing') }))
    }
  })
  const canvas = page.locator('.cx-research-canvas'), content = canvas.locator('.pan-content')
  const camera = () => content.evaluate(el => { const m = new DOMMatrix(getComputedStyle(el).transform); return { x: m.e, y: m.f, k: m.a } })
  const restingFrame = await canvas.boundingBox(), restingCamera = await camera()
  const projects = page.locator('.m-sheet-tab[data-guide="stage-projects"]')
  await projects.tap()
  await page.locator('.m-sheet.open [data-sheet-tab="projects"] .project-title').waitFor()
  check('stage projects leave the research workspace free', await page.locator('.cx-main .cx-projects').count() === 0)
  assert.deepEqual(await canvas.boundingBox(), restingFrame)
  assert.deepEqual(await camera(), restingCamera)
  await projects.tap()
  await page.locator('.m-sheet.open').waitFor({ state: 'detached' })
  check('closing stage projects preserves the research frame and camera', JSON.stringify(await canvas.boundingBox()) === JSON.stringify(restingFrame)
    && JSON.stringify(await camera()) === JSON.stringify(restingCamera))
  const nodePoint = () => canvas.locator('.cx-node').evaluateAll(nodes => {
    const f = document.querySelector('.cx-research-canvas').getBoundingClientRect()
    for (const node of [...nodes].sort((a, b) => Number(a.classList.contains('picked')) - Number(b.classList.contains('picked')))) {
      const r = node.getBoundingClientRect()
      const left = Math.max(r.left + 4, f.left + 20), right = Math.min(r.right - 4, f.right - 20)
      const top = Math.max(r.top + 4, f.top + 15), bottom = Math.min(r.bottom - 4, f.bottom - 15)
      const x = (left + right) / 2, y = (top + bottom) / 2
      if (right > left && bottom > top && document.elementFromPoint(x, y)?.closest('.cx-node') === node) return { x, y }
    }
    throw new Error('No visible research card')
  })
  const cdp = await context.newCDPSession(page)
  const send = async (type, points) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([id, x, y]) => ({ id, x, y })) })
    await page.waitForTimeout(35)
  }
  const p = await nodePoint(), before = await camera()
  const gameBefore = await page.locator('[data-testid="codex-mobile-snapshot"]').textContent()
  await send('touchStart', [[1, p.x, p.y]])
  await send('touchMove', [[1, p.x - 12, p.y - 8]])
  const first = await camera()
  await send('touchMove', [[1, p.x - 72, p.y - 48]])
  const second = await camera()
  report.events = await page.evaluate(() => window.touchEvents)
  report.drag = { before, first, second }
  await page.screenshot({ path: path.join(out, 'drag.png') })
  check('card-origin touch drag continues after capture transfers to canvas', Math.abs(second.x - first.x) > 30 || Math.abs(second.y - first.y) > 20)
  await send('touchEnd', [])
  check('drag preserves research, funds and goal', await page.locator('[data-testid="codex-mobile-snapshot"]').textContent() === gameBefore)
  check('drag does not open research drawer', await page.locator('.m-sheet.open').count() === 0)
  check('release ends grabbing', !await canvas.evaluate(el => el.classList.contains('grabbing')))
  const tap = await nodePoint()
  await page.touchscreen.tap(tap.x, tap.y)
  await page.locator('.m-sheet.open').waitFor()
  check('fresh tap still opens research details', await page.locator('.m-sheet.open').count() === 1)
  await page.evaluate(async () => { const { openSheet } = await import('/src/ui/kit/MobileSheet.tsx'); openSheet('codex', null) })
  await page.waitForTimeout(250)
  const b = await canvas.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2
  await send('touchStart', [[1, x - 25, y], [2, x + 25, y]])
  const pinchedBefore = await camera()
  await send('touchMove', [[1, x - 60, y], [2, x + 60, y]])
  check('two fingers zoom research tree', (await camera()).k > pinchedBefore.k * 1.5)
  await send('touchEnd', [[1, x - 60, y]])
  const oneLeft = await camera()
  await send('touchMove', [[1, x - 80, y - 25]])
  check('remaining finger does not jump after pinch', JSON.stringify(await camera()) === JSON.stringify(oneLeft))
  await send('touchEnd', [])
  check('pinch releases cleanly', !await canvas.evaluate(el => el.classList.contains('grabbing')))
  // Force native capture loss while a card-origin drag is active.
  const q = await nodePoint()
  await send('touchStart', [[1, q.x, q.y]])
  await send('touchMove', [[1, q.x - 10, q.y - 10]])
  await send('touchMove', [[1, q.x - 15, q.y - 15]])
  await page.evaluate(() => { const el = document.querySelector('.cx-research-canvas'); const id = window.touchEvents.filter(e => e.type === 'pointerdown').at(-1).id; el.releasePointerCapture(id) })
  await send('touchMove', [[1, q.x - 30, q.y - 30]])
  await page.waitForFunction(() => !document.querySelector('.cx-research-canvas').classList.contains('grabbing'))
  check('actual canvas capture loss cancels drag', !await canvas.evaluate(el => el.classList.contains('grabbing')))
  await send('touchCancel', [])
  const cancelled = await nodePoint()
  await send('touchStart', [[1, cancelled.x, cancelled.y]])
  await send('touchMove', [[1, cancelled.x - 10, cancelled.y - 10]])
  await send('touchCancel', [])
  check('native touch cancellation ends grabbing', !await canvas.evaluate(el => el.classList.contains('grabbing')))
  const resumed = await nodePoint()
  await send('touchStart', [[1, resumed.x, resumed.y]])
  await send('touchMove', [[1, resumed.x - 10, resumed.y - 10]])
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.waitForFunction(() => !document.querySelector('.cx-research-canvas').classList.contains('grabbing'))
  await send('touchEnd', [])
  check('window blur cancels active drag', !await canvas.evaluate(el => el.classList.contains('grabbing')))
  // Desktop input uses the same component but has no implicit touch capture.
  await page.setViewportSize({ width: 1100, height: 1000 })
  await page.locator('.fixture-tools button').nth(3).click()
  await page.waitForTimeout(300)
  const mouse = await nodePoint(), mouseBefore = await camera()
  await page.mouse.move(mouse.x, mouse.y); await page.mouse.down()
  await page.mouse.move(mouse.x - 15, mouse.y - 10)
  await page.mouse.move(mouse.x - 75, mouse.y - 60)
  await page.mouse.up()
  const mouseAfter = await camera()
  check('desktop mouse drag remains functional', Math.abs(mouseAfter.x - mouseBefore.x) > 30 || Math.abs(mouseAfter.y - mouseBefore.y) > 20)
  await page.locator('.cx-inspector-switch [data-guide="stage-projects"]').click()
  const projectsPane = page.locator('.cx-projects'), listToggle = projectsPane.locator('.stage-projects > summary')
  const textArea = () => projectsPane.evaluate(el => ({ width: el.clientWidth, overflows: el.scrollHeight > el.clientHeight }))
  const folded = await textArea()
  await listToggle.click()
  await projectsPane.locator('.project-card').first().waitFor()
  const expanded = await textArea()
  check('opening a scrollable project list preserves text width', !folded.overflows && expanded.overflows && expanded.width === folded.width)
  await listToggle.click()
  await projectsPane.locator('.project-card').first().waitFor({ state: 'detached' })
  assert.deepEqual(await textArea(), folded)
  check('no browser errors', report.errors.length === 0)
} finally {
  if (page) report.events = await page.evaluate(() => window.touchEvents).catch(() => report.events)
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
