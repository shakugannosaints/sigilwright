import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-11/ink-processing'), scratch = 'F:/temp/codex/sigilwright-processing-browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [], checks = []
await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }))
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
const ready = () => page.waitForFunction(() => window.inkProcessingFixture?.studio.getState().solveReady && document.querySelector('[data-processing-overlay]'))
const settle = () => page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
try {
  await page.goto(process.env.SW_PROCESSING_QA_URL ?? 'http://127.0.0.1:3017/tests/fixtures/ink-processing.html')
  await ready(); await settle()
  await page.evaluate(() => {
    const f = window.inkProcessingFixture
    f.game.setNodeCfg(f.dyer, { auto: 0 }); f.game.setNodeCfg(f.mixer, { auto: 0 })
  })
  for (const id of ['direct', 'winding', 'parallel', 'concentrated', 'shortcut', 'mixer', 'separate', 'unpainted']) {
    await page.locator(`[data-case="${id}"]`).click(); await ready()
    const detail = await page.evaluate(async () => {
      const f = window.inkProcessingFixture, s = f.studio.getState()
      const { analyzeProcessing } = await import('/src/core/ink/processing.ts')
      const a = analyzeProcessing(s.doc, s.processingRecipe)
      const device = s.processingRecipe === 'steam' ? f.mixer : f.dyer
      f.game.setInkProcessingDesign(device, s.designId)
      f.game.setNodeCfg(device, { auto: 1 })
      const status = f.game.productionFor().devices.get(device)
      f.game.setNodeCfg(device, { auto: 0 })
      return { name: s.name, factor: a.factor, transport: a.transport, completion: a.completion, balance: a.balance,
        actualPerMinute: status.rate.mul(60).toNumber(), capacityPerMinute: status.capacity.mul(60).toNumber(), warning: a.warning }
    })
    checks.push({ case: id, ...detail })
    if (['parallel', 'mixer'].includes(id)) {
      await page.evaluate(id => {
        const f = window.inkProcessingFixture
        f.game.setNodeCfg(id === 'mixer' ? f.mixer : f.dyer, { auto: 1 })
      }, id)
      await settle()
      await page.screenshot({ path: resolve(out, `${id}-zh.png`) })
    }
  }
  assert.ok(checks.find(x => x.case === 'parallel').factor > checks.find(x => x.case === 'concentrated').factor * 2)
  assert.ok(checks.find(x => x.case === 'mixer').factor > 1)
  assert.equal(checks.find(x => x.case === 'separate').actualPerMinute, 0)
  await page.locator('[data-case="concentrated"]').click(); await ready()
  await page.getByRole('button', { name: '定位处理不足', exact: true }).click()
  await page.waitForFunction(() => window.inkProcessingFixture.studio.getState().focusShapes?.length > 0)
  checks.push({ case: 'working-path diagnostic highlight' })
  await page.getByRole('button', { name: '取消定位', exact: true }).click()
  await page.locator('[data-case="parallel"]').click(); await ready()
  const before = await page.evaluate(async () => {
    const f = window.inkProcessingFixture, st = f.studio.getState()
    const { paintInterval } = await import('/src/core/ink/pigment.ts')
    const doc = { ...st.doc, shapes: st.doc.shapes.map(s => paintInterval(s, 0, 1, { water: 1 })) }
    const bill = f.game.inkEditBill(st.doc, doc), water = f.game.state.res['ink.water'].toNumber()
    f.studio.getState().commit(doc, [])
    return { bill, water }
  })
  await ready()
  const preview = await page.evaluate(async () => {
    const f = window.inkProcessingFixture
    const { analyzeProcessing } = await import('/src/core/ink/processing.ts')
    return { water: f.game.state.res['ink.water'].toNumber(), factor: analyzeProcessing(f.studio.getState().doc, 'fire').factor }
  })
  assert.equal(preview.water, before.water)
  await page.locator('[data-guide="save"]').click()
  await page.waitForFunction(water => window.inkProcessingFixture.game.state.res['ink.water'].lt(water), before.water)
  await ready()
  const paid = await page.evaluate(async () => {
    const f = window.inkProcessingFixture
    const { analyzeProcessing } = await import('/src/core/ink/processing.ts')
    return { water: f.game.state.res['ink.water'].toNumber(), factor: analyzeProcessing(f.game.state.designs[f.studio.getState().designId].doc, 'fire').factor }
  })
  assert.ok(Math.abs(paid.water - (before.water - before.bill['ink.water'])) < 1e-8)
  assert.equal(paid.factor, preview.factor)
  checks.push({ case: 'free draft, actual save payment and matching saved processing', before, preview, paid })
  await page.evaluate(() => window.inkProcessingFixture.ui.setState({ toasts: [] }))
  for (const locale of ['zh-CN', 'en-US']) {
    await page.evaluate(locale => window.inkProcessingFixture.ui.getState().setSettings({ locale, fontScale: 1.5 }), locale)
    await settle()
    const panel = page.getByTestId('processing-analysis')
    const geometry = await panel.locator('.processing-body').evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth }))
    assert.ok(geometry.content <= geometry.width + 1, JSON.stringify(geometry))
    await panel.locator('.processing-body').evaluate(el => { el.scrollTop = el.scrollHeight })
    assert.ok(await panel.locator('button').last().isVisible())
    await panel.locator('.processing-body').evaluate(el => { el.scrollTop = 0 })
    await page.screenshot({ path: resolve(out, `analysis-${locale}-150.png`) })
    checks.push({ case: `analysis ${locale} 150%`, geometry })
  }
  await page.evaluate(() => window.inkProcessingFixture.ui.getState().setView('blueprint'))
  const dyer = page.locator('[data-guide="node-ink-dyer"]'), choice = dyer.getByLabel('Processing sigil', { exact: true })
  await choice.waitFor()
  await choice.selectOption('')
  assert.equal(await dyer.locator('[data-device-processing-factor]').count(), 0)
  const parallel = await page.evaluate(() => window.inkProcessingFixture.ids.parallel)
  await choice.selectOption(parallel)
  await dyer.locator('[data-device-processing-factor]').waitFor()
  const blueprintWidths = await dyer.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth }))
  assert.ok(blueprintWidths.content <= blueprintWidths.width + 1, JSON.stringify(blueprintWidths))
  checks.push({ case: 'blueprint assignment and built-in fallback', blueprintWidths })
  await page.evaluate(() => {
    const f = window.inkProcessingFixture, ui = f.ui.getState()
    ui.setSettings({ panels: { ...ui.settings.panels, 'blueprint.left': { width: 256, collapsed: true }, 'blueprint.right': { width: 300, collapsed: true } } })
  })
  await dyer.evaluate(el => el.closest('.react-flow__node').dispatchEvent(new CustomEvent('sw:search-focus', { bubbles: true })))
  await page.waitForTimeout(450); await settle()
  const deviceBox = await dyer.boundingBox()
  assert.ok(deviceBox.x > 0 && deviceBox.x + deviceBox.width < 1440 && deviceBox.y > 250 && deviceBox.y + deviceBox.height <= 1000)
  await page.screenshot({ path: resolve(out, 'blueprint-en-US-150.png') })
  await dyer.locator('.bpn-head').dblclick(); await ready()
  assert.equal(await page.evaluate(() => window.inkProcessingFixture.studio.getState().processingRecipe), 'fire')
  checks.push({ case: 'device double-click opens its processing recipe' })
  for (const locale of ['zh-CN', 'en-US']) {
    await page.evaluate(locale => { const ui = window.inkProcessingFixture.ui.getState(); ui.setSettings({ locale, fontScale: 1.5 }); ui.focusCodex('wiki:ink-processing') }, locale)
    await page.locator('[data-wiki-entry="ink-processing"]').click()
    const section = page.locator('#wiki-ink-processing-coating').locator('..')
    await section.waitFor(); await section.evaluate(el => el.scrollIntoView({ block: 'start' })); await settle()
    const text = await section.innerText()
    assert.ok(text.includes('2.5') && text.includes('8') && !text.includes('{processing'))
    checks.push({ case: `wiki ${locale} 150%`, text })
    await page.screenshot({ path: resolve(out, `wiki-${locale}-150.png`) })
  }
  await page.evaluate(() => window.inkProcessingFixture.load('mixer'))
  await ready(); await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.inkProcessingFixture.ui.getState().setSettings({ locale: 'en-US', fontScale: 1.5 }))
  await page.locator('[data-sheet="studio"] .m-sheet-tab').click(); await settle()
  const body = page.getByTestId('processing-analysis')
  const mobile = await body.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth, height: el.clientHeight }))
  assert.ok(mobile.content <= mobile.width + 1 && mobile.height > 100, JSON.stringify(mobile))
  await body.evaluate(el => { el.scrollTop = el.scrollHeight }); await settle()
  const wiki = page.getByRole('button', { name: 'Read processing sigil WIKI', exact: true })
  const buttonBox = await wiki.boundingBox(), bodyBox = await body.boundingBox()
  assert.ok(buttonBox.y >= bodyBox.y && buttonBox.y + buttonBox.height <= bodyBox.y + bodyBox.height + 1)
  checks.push({ case: 'mobile en-US 150% analysis footer', mobile })
  await page.screenshot({ path: resolve(out, 'mobile-en-US-150.png') })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.evaluate(async () => {
    const f = window.inkProcessingFixture, { emptyDoc } = await import('/src/core/sigil/types.ts')
    f.ui.getState().setSettings({ locale: 'zh-CN', fontScale: 1 })
    f.ids.ports = f.game.createDesign('接口吸附验证', emptyDoc()); f.load('ports')
  })
  await ready(); await settle()
  await page.evaluate(() => window.inkProcessingFixture.studio.getState().setTool('segment'))
  const ports = await page.locator('[data-processing-overlay] circle').evaluateAll(els => els.map(el => {
    const p = new DOMPoint(+el.getAttribute('cx'), +el.getAttribute('cy')).matrixTransform(el.getScreenCTM())
    return { x: p.x, y: p.y }
  }))
  await page.mouse.move(ports[0].x + 3, ports[0].y + 2); await page.mouse.down()
  await page.mouse.move(ports[1].x - 3, ports[1].y - 2, { steps: 12 }); await page.mouse.up()
  await ready()
  const path = await page.evaluate(() => window.inkProcessingFixture.studio.getState().doc.shapes[0]?.p)
  assert.ok(Math.abs(path.x1 + .85) < 1e-8 && Math.abs(path.y1) < 1e-8 && Math.abs(path.x2 - .85) < 1e-8 && Math.abs(path.y2) < 1e-8, JSON.stringify(path))
  checks.push({ case: 'actual pointer drawing snaps to fixed interfaces', path })
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'browser.json'), JSON.stringify({ checks, errors, limitation: 'Memory-only fixture grants recorded mature ordinary investments and ink stocks, using real graduation drawings, routing and fusion. Drawings and research pay actual ink; this is functional and visual verification, not player pacing.' }, null, 2) + '\n')
  console.log(JSON.stringify({ checks: checks.length, errors }))
} catch (error) {
  await page.screenshot({ path: resolve(scratch, 'failure.png') }).catch(() => undefined)
  console.error(JSON.stringify({ errors, state: await page.locator('[data-testid="processing-state"]').textContent().catch(() => undefined) }))
  throw error
} finally { await browser.close() }
