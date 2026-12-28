import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const out = path.resolve('docs/reviews/2026-10-23/ley-integration'), url = process.env.LEY_URL ?? 'http://127.0.0.1:5177/tests/fixtures/ley-spellcraft.html'
await fs.mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true }), errors = [], checks = []
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 } }), page = await context.newPage()
  page.on('pageerror', e => errors.push(String(e))); page.setDefaultTimeout(12000)
  await page.goto(url); await page.locator('.ley-svg').waitFor(); await page.evaluate(() => document.fonts.ready)
  const state = () => page.evaluate(() => window.__leyFixture())
  const button = name => page.getByRole('button', { name, exact: true })
  const tool = name => page.locator('.ley-tools').getByRole('button', { name, exact: true })
  const world = p => page.locator('.ley-svg').evaluate((svg, p) => {
    const q = new DOMPoint(p.x, -p.y).matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y }
  }, p)
  const click = async p => { const q = await world(p); await page.mouse.click(q.x, q.y) }
  const hover = async p => { const q = await world(p); await page.mouse.move(q.x, q.y) }
  const drag = async (a, b) => { const p = await world(a), q = await world(b); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 8 }); await page.mouse.up() }
  const count = n => page.waitForFunction(n => window.__leyFixture().ley.lines.length === n, n)
  const shot = name => page.screenshot({ path: path.join(out, name + '.png') })
  await page.locator('[data-fixture="locked"]').click()
  assert(await tool('贯切线').isDisabled()); assert(await tool('定心圆弧').isDisabled()); assert(!(await tool('贯盘直线').isDisabled()))
  checks.push('Research locks keep the original drawing tool available')

  await page.locator('[data-fixture-scene="beams"]').click()
  let pts = (await state()).example.points
  await tool('贯切线').click(); await click(pts[0]); await hover(pts[1]); await page.locator('.ley-preview').waitFor()
  await shot('tangent-preview'); await click(pts[1]); await count(1)
  assert((await state()).analysis.spellcraft.relations.some(r => r.type === 'tangent'))
  await button('右侧切线').click(); await click(pts[1]); await count(2)
  assert((await state()).analysis.spellcraft.relations.some(r => r.type === 'paired'))
  const pair = (await state()).ley
  await page.locator('.ley-tools').getByRole('button', { name: /撤销/ }).click(); await count(1)
  await page.locator('.ley-tools').getByRole('button', { name: /重做/ }).click(); await count(2)
  assert.deepEqual((await state()).ley, pair)
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.ley-preview').count(), 0)
  checks.push('Pointer tangent preview, both sides, undo, redo and cancellation')

  await tool('移动').click()
  const selected = pair.lines[1], endpoint = selected.b
  await click({ x: selected.a.x * .25 + selected.b.x * .75, y: selected.a.y * .25 + selected.b.y * .75 })
  await page.locator('.ley-handle').first().waitFor()
  await drag(endpoint, { x: endpoint.x, y: endpoint.y + .15 })
  assert.notDeepEqual((await state()).ley, pair)
  await page.keyboard.press('Control+z'); assert.deepEqual((await state()).ley, pair)
  await tool('贯盘直线').click(); await drag(pts[2], pts[3]); await count(3)
  assert.equal((await state()).ley.lines[2].kind, undefined)
  const beforeCamera = (await state()).ley, beforeView = await page.locator('.ley-svg').getAttribute('viewBox')
  await button('放大阵位图').click(); assert.notEqual(await page.locator('.ley-svg').getAttribute('viewBox'), beforeView)
  await tool('平移视图').click(); const zoomed = await page.locator('.ley-svg').getAttribute('viewBox')
  await drag({ x: -.1, y: -.2 }, { x: .1, y: -.1 }); assert.notEqual(await page.locator('.ley-svg').getAttribute('viewBox'), zoomed)
  assert.deepEqual((await state()).ley, beforeCamera); await page.locator('.ley-tools').getByRole('button', { name: '缩放至整个界环', exact: true }).click()
  checks.push('Finite endpoint edit, original disk-wide drawing and camera pan/zoom preserve geometry')

  await page.locator('[data-fixture-scene="combined"]').click(); pts = (await state()).example.points
  await tool('贯切线').click(); await click(pts[0]); await click(pts[1]); await button('右侧切线').click(); await click(pts[1]); await count(2)
  await tool('定心圆弧').click(); await click(pts[0]); await click(pts[2]); await hover(pts[3]); await shot('arc-preview'); await click(pts[3]); await count(3)
  await click(pts[4]); await click(pts[5]); await count(4)
  await tool('有限直线').click(); await drag(pts[0], pts[4]); await drag(pts[0], pts[5]); await count(6)
  await tool('定心圆弧').click(); await click(pts[1]); await click(pts[4]); await click(pts[5]); await count(7)
  const constructed = await state()
  assert(constructed.analysis.spellcraft.relations.some(r => r.type === 'radial'))
  assert(constructed.analysis.spellcraft.relations.some(r => r.type === 'junction'))
  await tool('移动').click(); await shot('constructed-desktop')
  checks.push('Seven-stroke combined construction through real pointer input')

  const arc = constructed.ley.lines[2]
  await click({ x: pts[0].x + .34 * Math.cos(.7), y: .34 * Math.sin(.7) })
  assert(await page.locator('.ley-arc-readout').isVisible())
  await drag(arc.b, { x: pts[0].x + .34 * Math.cos(-1.3), y: .34 * Math.sin(-1.3) })
  const edited = (await state()).ley.lines[2]
  assert.notDeepEqual(edited, arc)
  const geometry = l => {
    const length = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y), offset = length * (1 - l.bulge ** 2) / (4 * l.bulge)
    return { x: (l.a.x + l.b.x) / 2 - (l.b.y - l.a.y) / length * offset, y: (l.a.y + l.b.y) / 2 + (l.b.x - l.a.x) / length * offset,
      radius: length * (1 + l.bulge ** 2) / (4 * Math.abs(l.bulge)) }
  }
  const ga = geometry(arc), gb = geometry(edited)
  assert(Math.hypot(ga.x - gb.x, ga.y - gb.y) < 1e-8); assert(Math.abs(ga.radius - gb.radius) < 1e-8)
  await page.keyboard.press('Control+z'); assert.deepEqual((await state()).ley, constructed.ley)
  checks.push('Arc endpoint handles preserve the circle centre and radius')

  const layouts = () => page.locator('.ley-tools [aria-haspopup="dialog"]').click()
  const field = page.locator('.ley-layouts textarea')
  await layouts()
  const fullCode = await field.inputValue()
  assert(fullCode.startsWith('SWLP1.'))
  await button('本地方案').click()
  await page.getByRole('textbox', { name: '方案名称', exact: true }).fill('精构回归')
  await button('保存方案').click(); assert.equal((await state()).presets.length, 1)
  await page.keyboard.press('Escape')
  await tool('移动').click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); await count(0)
  await layouts(); await button('本地方案').click()
  await page.locator('.ley-layouts select').selectOption({ index: 1 })
  await button('恢复方案').click(); await count(7); assert.deepEqual((await state()).ley, constructed.ley)
  await layouts(); await button('仅线条').click()
  const code = await field.inputValue(); assert(code.startsWith('SWL2.'))
  await button('导入').click(); await field.fill(code)
  await button('替换当前线条').click(); await count(7)
  assert.deepEqual((await state()).ley.lines.map(({ id, ...l }) => l), constructed.ley.lines.map(({ id, ...l }) => l))
  checks.push('Toolbar presets, full layout export and confirmed SWL2 import')

  await page.locator('.ley-relation').first().hover(); assert(await page.locator('.ley-node.dim').count() > 0)
  await shot('relationship-highlight')
  await button('阅读构造示例').click(); await page.locator('[data-ley-example="beams"]').waitFor()
  for (const id of ['beams', 'orbits', 'junctions', 'combined']) {
    const card = page.locator(`[data-ley-example="${id}"]`), next = card.getByRole('button', { name: '下一笔', exact: true })
    await card.locator('.wiki-example-reveal>summary').click()
    while (!(await next.isDisabled())) await next.click()
  }
  await page.locator('[data-ley-example="combined"]').scrollIntoViewIfNeeded(); await shot('wiki-steps-zh')
  await page.locator('[data-fixture="en"]').click(); await shot('wiki-steps-en')
  await page.locator('[data-fixture="zh"]').click()
  await page.locator('[data-fixture="research"]').click(); await page.getByText('弧轨绘法', { exact: true }).last().waitFor(); await shot('research')
  await page.locator('[data-fixture="stars"]').click(); await page.locator('[data-guide="star-s5.spellcraft.tangent"]').waitFor(); await page.locator('[data-star-overview]').click(); await shot('stars')
  checks.push('Relationship highlighting, four wiki sequences, Chinese/English, research and star entries')

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), mobile = await mobileContext.newPage()
  mobile.on('pageerror', e => errors.push(String(e))); await mobile.goto(url); await mobile.locator('.ley-svg').waitFor()
  await mobile.locator('[data-fixture="mobile"]').tap()
  const tapWorld = async p => { const q = await mobile.locator('.ley-svg').evaluate((svg, p) => { const q = new DOMPoint(p.x, -p.y).matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y } }, p); await mobile.touchscreen.tap(q.x, q.y) }
  const mp = await mobile.evaluate(() => window.__leyFixture().example.points)
  await mobile.getByRole('button', { name: '贯切线', exact: true }).tap(); await tapWorld(mp[0]); await tapWorld(mp[1])
  assert.equal(await mobile.evaluate(() => window.__leyFixture().ley.lines.length), 1)
  await mobile.getByRole('button', { name: '右侧切线', exact: true }).tap(); await tapWorld(mp[1])
  assert.equal(await mobile.evaluate(() => window.__leyFixture().ley.lines.length), 2)
  await mobile.screenshot({ path: path.join(out, 'mobile-tangents.png') })
  await mobile.getByRole('button', { name: '定心圆弧', exact: true }).tap(); await tapWorld(mp[0]); await tapWorld(mp[2]); await tapWorld(mp[3])
  assert.equal(await mobile.evaluate(() => window.__leyFixture().ley.lines.length), 3)
  await mobile.screenshot({ path: path.join(out, 'mobile-arc.png') })
  const mobileBefore = await mobile.evaluate(() => window.__leyFixture().ley)
  await mobile.getByRole('button', { name: '放大阵位图', exact: true }).tap()
  await mobile.getByRole('button', { name: '平移视图', exact: true }).tap()
  const box = await mobile.locator('.ley-svg').boundingBox(), start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }, viewBefore = await mobile.locator('.ley-svg').getAttribute('viewBox')
  const cdp = await mobileContext.newCDPSession(mobile)
  // Chromium completes the native gesture before the following tap. Independent raw
  // touch packets can leave its synthetic gesture recognizer suppressing that tap.
  await cdp.send('Input.synthesizeScrollGesture', { ...start, xDistance: 35, yDistance: 20, gestureSourceType: 'touch', preventFling: true, speed: 300 })
  assert.notEqual(await mobile.locator('.ley-svg').getAttribute('viewBox'), viewBefore)
  assert.deepEqual(await mobile.evaluate(() => window.__leyFixture().ley), mobileBefore)
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
  assert.equal(overflow, false)
  await mobile.locator('[data-fixture="wiki"]').tap(); await mobile.locator('[data-ley-example="beams"]').waitFor()
  await mobile.locator('[data-ley-example="beams"] .wiki-example-reveal>summary').tap()
  await mobile.locator('[data-fixture="en"]').tap(); await mobile.locator('[data-fixture="large"]').tap()
  await mobile.locator('[data-ley-example="beams"] h3').getByText('Tangent sigil', { exact: true }).waitFor()
  await mobile.locator('[data-ley-example="beams"]').scrollIntoViewIfNeeded(); await mobile.screenshot({ path: path.join(out, 'mobile-wiki-large-en.png') })
  assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  checks.push('390px touch drawing, both tangent sides, three-click arc, camera pan/zoom and 150% English wiki')
  assert.deepEqual(errors, [])
  await fs.writeFile(path.join(out, 'browser.json'), JSON.stringify({ browser: await browser.version(), checks, errors }, null, 2) + '\n')
  console.log(JSON.stringify({ checks: checks.length, errors }))
} catch (error) { console.error(error); process.exitCode = 1 } finally { await browser.close() }
