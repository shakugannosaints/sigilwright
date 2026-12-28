import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const url = process.env.LEY_URL ?? 'http://127.0.0.1:5177/'
const out = path.resolve(process.env.LEY_OUT ?? 'docs/reviews/2026-10-23/ley-ui-review')
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--mute-audio'] })
const errors = [], checks = [], measurements = {}, wikiSteps = []
let current
async function launch(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', ...options })
  const page = await context.newPage(); current = page; page.setDefaultTimeout(12000)
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(url)
  await page.locator('button.ts-go').click()
  await page.locator('.studio').waitFor()
  await page.evaluate(async () => { window.leyReview = await import('/tests/fixtures/ley-ui-review.ts') })
  return { context, page }
}
async function seed(page, full = false, lens = true, options = {}) {
  await page.evaluate(({ full, lens, options }) => { window.example = window.leyReview.setupLeyReview(full, lens, options) }, { full, lens, options })
  await page.locator('[data-guide="nav-ley"]').click()
  await page.locator('.ley-svg').waitFor()
}
const state = page => page.evaluate(() => window.leyReview.leyReviewState())
const world = (page, p) => page.locator('.ley-svg').evaluate((svg, p) => {
  const q = new DOMPoint(p.x, -p.y).matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y }
}, p)
const click = async (page, p) => { const q = await world(page, p); await page.mouse.click(q.x, q.y) }
const tap = async (page, p) => { const q = await world(page, p); await page.touchscreen.tap(q.x, q.y) }
const drag = async (page, a, b) => {
  const p = await world(page, a), q = await world(page, b)
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 10 }); await page.mouse.up()
}
const tool = (page, name) => page.locator('.ley-tools').getByRole('button', { name, exact: true })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const count = (page, n) => page.waitForFunction(n => window.leyReview.leyReviewState().ley.lines.length === n, n)
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' })
const check = text => { checks.push(text); console.log(`PASS ${text}`) }

try {
  const { page } = await launch()
  await seed(page)
  const pts = await page.evaluate(() => window.example.points)
  await tool(page, '贯切线').click(); await click(page, pts[0]); await click(page, pts[1]); await count(page, 1)
  const one = await state(page)
  await button(page, '右侧切线').click(); await click(page, pts[1]); await count(page, 2)
  assert((await state(page)).mul.p1 > one.mul.p1)
  await tool(page, '定心圆弧').click(); await click(page, pts[0]); await click(page, pts[2]); await click(page, pts[3]); await count(page, 3)
  await click(page, pts[4]); await click(page, pts[5]); await count(page, 4)
  await tool(page, '有限直线').click(); await drag(page, pts[0], pts[4]); await drag(page, pts[0], pts[5]); await count(page, 6)
  await tool(page, '定心圆弧').click(); await click(page, pts[1]); await click(page, pts[4]); await click(page, pts[5]); await count(page, 7)
  const made = await state(page)
  assert(made.spellcraft.relations.some(r => r.type === 'radial')); assert(made.spellcraft.relations.some(r => r.type === 'junction'))
  await tool(page, '移动').click(); await shot(page, 'desktop-drawn')
  check('Full App: seven strokes drawn by mouse, paired tangency, consecutive arcs, radial alignment and junctions')

  const arc = made.ley.lines[2]
  await click(page, { x: pts[0].x + .34 * Math.cos(.7), y: .34 * Math.sin(.7) })
  await page.locator('.ley-handle').first().waitFor()
  await drag(page, arc.b, { x: pts[0].x + .34 * Math.cos(-1.3), y: .34 * Math.sin(-1.3) })
  assert.notDeepEqual((await state(page)).ley, made.ley)
  await page.keyboard.press('Control+z'); assert.deepEqual((await state(page)).ley, made.ley)
  await page.keyboard.press('Control+Shift+z'); assert.notDeepEqual((await state(page)).ley, made.ley)
  await page.keyboard.press('Control+z'); await page.keyboard.press('Escape')
  assert.equal(await page.locator('.ley-handle').count(), 0)
  const view = await page.locator('.ley-svg').getAttribute('viewBox')
  await button(page, '放大阵位图').click(); await tool(page, '平移视图').click()
  await drag(page, { x: -.1, y: -.2 }, { x: .1, y: -.1 })
  assert.notEqual(await page.locator('.ley-svg').getAttribute('viewBox'), view)
  assert.deepEqual((await state(page)).ley, made.ley)
  await page.locator('.ley-tools').getByRole('button', { name: '缩放至整个界环', exact: true }).click()
  assert.equal(await page.locator('.ley-svg').getAttribute('viewBox'), view)
  check('Endpoint editing, keyboard undo/redo, Escape and camera controls')

  const layouts = () => page.locator('.ley-tools [aria-haspopup="dialog"]').click()
  const field = page.locator('.ley-layouts textarea')
  await layouts()
  const fullCode = await field.inputValue()
  assert(fullCode.startsWith('SWLP1.'))
  await button(page, '本地方案').click()
  await page.getByRole('textbox', { name: '方案名称', exact: true }).fill('精构回归')
  await button(page, '保存方案').click(); assert.equal((await state(page)).presets.length, 1)
  await page.keyboard.press('Escape')
  await tool(page, '移动').click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await count(page, 0)
  await layouts(); await button(page, '本地方案').click()
  await page.locator('.ley-layouts select').selectOption({ index: 1 })
  await button(page, '恢复方案').click(); await count(page, 7); assert.deepEqual((await state(page)).ley, made.ley)
  await layouts(); await button(page, '仅线条').click()
  const code = await field.inputValue(); assert(code.startsWith('SWL2.'))
  await button(page, '导入').click(); await field.fill(code)
  await button(page, '替换当前线条').click(); await count(page, 7)
  assert.deepEqual((await state(page)).ley.lines.map(({ id, ...l }) => l), made.ley.lines.map(({ id, ...l }) => l))
  check('Toolbar presets, full layout export and confirmed SWL2 import')

  await seed(page, true)
  await page.waitForFunction(() => !document.querySelector('.bp-preview-status') && document.querySelector('.resource-bar')?.textContent?.includes('/s'))
  const real = await state(page); measurements.mixed = real.mul; measurements.mean = real.mean
  const values = await page.evaluate(async () => {
    const { fmtMul, fmtPct } = await import('/src/core/math/format.ts')
    const s = window.leyReview.leyReviewState()
    return { mean: fmtMul(s.mean), mul: Object.fromEntries(Object.entries(s.mul).map(([id, v]) => [id, fmtMul(v)])),
      parts: Object.fromEntries(Object.entries(s.byFamily).map(([family, values]) => [family, Object.fromEntries(Object.entries(values).map(([id, v]) => [id, `+${fmtPct(v)}`]))])) }
  })
  assert.equal(await page.locator('.an-big').innerText(), values.mean)
  assert.equal(await page.locator('.ley-count').innerText(), '7 笔提供支撑')
  for (const p of real.points) {
    const row = page.locator(`[data-ley-node="${p.id}"]`)
    assert.equal(await row.locator('.an-val').innerText(), values.mul[p.id])
    await row.locator('summary').click()
    for (const [family, bonus] of Object.entries(real.byFamily)) if (bonus[p.id] > 0)
      assert.equal(await row.locator(`[data-ley-family="${family}"] .mono`).innerText(), values.parts[family][p.id])
    const sum = Object.values(real.byFamily).reduce((s, shares) => s + (shares[p.id] ?? 0), 1)
    assert(Math.abs(sum - real.mul[p.id]) < 1e-10)
    await row.locator('summary').click()
  }
  assert.equal(real.roles.find(p => p.id === 'p1').m, real.mul.p1)
  await page.locator('[data-ley-node="p1"] summary').click(); await shot(page, 'desktop-rewards')
  await page.locator('[data-ley-node="p1"] summary').click()
  await page.locator('.ley-relation').first().hover()
  assert(await page.locator('.ley-node.dim').count() > 0); await shot(page, 'relation-highlight')
  check('All six array multipliers, every contribution, generator geometric mean, amplifier m and seven supporting strokes match native Game')

  await tool(page, '定心圆弧').hover(); await page.locator('.tip-facts').waitFor()
  assert((await page.locator('.tip-summary').innerText()).includes('共心弧轨'))
  assert((await page.locator('.tip-facts').innerText()).includes('依次点击圆心、起点、终点'))
  await shot(page, 'tool-tip')
  await page.mouse.move(800, 700)
  await button(page, '阅读构造示例').click(); await page.locator('[data-ley-example="beams"]').waitFor()
  for (const id of ['beams', 'orbits', 'junctions', 'combined']) {
    const card = page.locator(`[data-ley-example="${id}"]`), next = card.getByRole('button', { name: '下一笔', exact: true })
    await card.locator('.wiki-example-reveal>summary').click()
    let step = 0
    for (;;) {
      const expected = await page.evaluate(async ({ id, step }) => {
        const { SPELLCRAFT_EXAMPLES } = await import('/src/content/ley/spellcraft-examples.ts')
        const { Game } = await import('/src/core/economy/game.ts')
        const { R } = await import('/src/core/registry/index.ts')
        const { analyzeLey } = await import('/src/core/ley/ley.ts')
        const { fmtMul } = await import('/src/core/math/format.ts')
        const g = new Game(); g.state.ward = 5; g.state.research.push('r.ley', 'r.ley.tangent', 'r.ley.orbit', 'r.ley.junction'); g.invalidate()
        const e = SPELLCRAFT_EXAMPLES.find(e => e.id === id)
        const a = analyzeLey(e.points, e.strokes.slice(0, step), { ...g.leyCtx(), maxLines: 24 }, R.leyRules.all(), R.leyNamed.all())
        return { mean: a.mean, display: fmtMul(a.mean), relations: a.spellcraft.relations.length }
      }, { id, step })
      assert.equal(await card.locator('p.mono').innerText(), `生成阵平均地脉倍率 ${expected.display} · 精构关系 ${expected.relations} 项`)
      wikiSteps.push({ id, step, ...expected })
      if (await next.isDisabled()) break
      await next.click(); step++
    }
  }
  await page.locator('[data-ley-example="combined"]').scrollIntoViewIfNeeded(); await shot(page, 'wiki-steps')
  check('Tool hover shows definition and controls; all 33 Wiki example states equal native analysis')

  await seed(page, true, false)
  await page.locator('[data-ley-node="p1"] summary').click()
  await page.locator('[data-ley-node="p1"] .an-eyebrow-row .help').hover()
  await page.locator('.tip-summary').filter({ hasText: '购买“地镜”后' }).waitFor()
  assert.equal((await state(page)).roles.find(p => p.id === 'p1').m, 1)
  await shot(page, 'lens-requirement')
  check('Before Ley Lens: geometric multiplier stays visible with its activation requirement and native m remains at base')

  await seed(page, true, true, { coincident: true })
  assert.equal(await page.locator('.ley-node-result').count(), 6)
  const aliases = await state(page); assert.equal(aliases.mul.p2, aliases.mul.p0)
  await page.locator('[data-ley-node="p5"] summary').click()
  await page.locator('[data-ley-node="p5"] .an-eyebrow-row .help').hover()
  await page.locator('.tip-summary').filter({ hasText: '增加阵位后' }).waitFor()
  check('Coincident instances retain separate result rows; slot-limited generators show their actual activation requirement')
  await seed(page, false, true, { locked: true })
  assert(await tool(page, '定心圆弧').isDisabled()); assert(!(await tool(page, '贯盘直线').isDisabled()))
  await page.locator('.ley-tool-slot').last().hover(); await page.locator('.tip-facts').waitFor()
  assert((await page.locator('.tip-facts').innerText()).includes('弧轨绘法'))
  check('Locked drawing tools expose the research requirement on hover')

  const { context: mc, page: mobile } = await launch({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await seed(mobile)
  await tool(mobile, '贯切线').tap(); await tap(mobile, pts[0]); await tap(mobile, pts[1]); await count(mobile, 1)
  await button(mobile, '右侧切线').tap(); await tap(mobile, pts[1]); await count(mobile, 2)
  await tool(mobile, '定心圆弧').tap(); await tap(mobile, pts[0]); await tap(mobile, pts[2]); await tap(mobile, pts[3]); await count(mobile, 3)
  await tap(mobile, pts[4]); await tap(mobile, pts[5]); await count(mobile, 4)
  const panel = await mobile.locator('.ley-construction').boundingBox(), canvas = await mobile.locator('.ley-svg').boundingBox()
  assert(panel.y + panel.height <= canvas.y + 1)
  await shot(mobile, 'mobile-drawing')
  const before = (await state(mobile)).ley
  await button(mobile, '放大阵位图').tap(); await tool(mobile, '平移视图').tap()
  const box = await mobile.locator('.ley-svg').boundingBox(), vb = await mobile.locator('.ley-svg').getAttribute('viewBox')
  const cdp = await mc.newCDPSession(mobile)
  await cdp.send('Input.synthesizeScrollGesture', { x: box.x + box.width / 2, y: box.y + box.height / 2, xDistance: 30, yDistance: 20, gestureSourceType: 'touch', preventFling: true, speed: 300 })
  assert.notEqual(await mobile.locator('.ley-svg').getAttribute('viewBox'), vb); assert.deepEqual((await state(mobile)).ley, before)
  await mobile.locator('.ley-tools [aria-haspopup="dialog"]').tap()
  const mobileCode = mobile.locator('.ley-layouts textarea')
  assert((await mobileCode.inputValue()).startsWith('SWLP1.'))
  await button(mobile, '仅线条').tap()
  assert((await mobileCode.inputValue()).startsWith('SWL2.'))
  await mobile.locator('.ley-layout-modal .modal-head button').tap()
  assert.deepEqual((await state(mobile)).ley, before)
  await mobile.locator('button[aria-controls="sheet-ley-main"]').tap()
  await mobile.locator('[data-ley-node="p1"] summary').tap()
  await mobile.locator('[data-ley-node="p1"] .ley-node-detail').scrollIntoViewIfNeeded(); await shot(mobile, 'mobile-rewards')
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  await button(mobile, '阅读构造示例').tap(); await mobile.locator('[data-ley-example="beams"]').waitFor()
  await mobile.locator('[data-ley-example="beams"] .wiki-example-reveal>summary').tap()
  await mobile.evaluate(async () => { const { useUI } = await import('/src/ui/store.ts'); useUI.getState().setSettings({ locale: 'en-US', fontScale: 1.5 }) })
  await mobile.locator('[data-ley-example="beams"]').scrollIntoViewIfNeeded(); await shot(mobile, 'mobile-wiki-large-en')
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  check('390px touch: both tangents, two arcs, unoccluded construction steps, pan/zoom, reward drawer and 150% English Wiki')
  assert.deepEqual(errors, [])
  await fs.writeFile(path.join(out, 'browser.json'), JSON.stringify({ browser: await browser.version(), checks, measurements, wikiSteps, errors }, null, 2) + '\n')
} catch (error) {
  if (current && !current.isClosed()) await shot(current, 'failure').catch(() => {})
  console.error(error); process.exitCode = 1
} finally { await browser.close() }
