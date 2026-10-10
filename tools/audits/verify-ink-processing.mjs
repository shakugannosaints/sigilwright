import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-11/ink-regions'), scratch = 'F:/temp/codex/sigilwright-regions-v2/browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [], checks = []
page.setDefaultTimeout(45000)
await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }))
page.on('pageerror', e => errors.push(e.message)); page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
const ready = () => page.waitForFunction(() => window.inkProcessingFixture?.studio.getState().solveReady && document.querySelector('[data-processing-overlay]'))
const settle = () => page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
try {
  await page.goto(process.env.SW_PROCESSING_QA_URL ?? 'http://127.0.0.1:3017/tests/fixtures/ink-processing.html', { waitUntil: 'domcontentloaded' })
  await ready(); await settle(); console.log('Fixture ready')
  for (const id of ['direct', 'winding', 'parallel', 'concentrated', 'shortcut', 'mixer', 'separate', 'unpainted', 'closed']) {
    await page.locator(`[data-case="${id}"]`).click(); await ready(); await settle()
    const detail = await page.evaluate(async () => {
      const f = window.inkProcessingFixture, s = f.studio.getState()
      const { analyzeProcessing } = await import('/src/core/ink/processing.ts')
      const a = analyzeProcessing(s.doc, s.processingRecipe, f.game.ctx()), device = s.processingRecipe === 'steam' ? f.mixer : f.dyer
      const status = f.game.productionFor().devices.get(device)
      return { name: s.name, factor: a.factor, area: a.area, regions: a.geometry.regions.length, relations: a.relations,
        capacityPerMinute: status.capacity.mul(60).toNumber(), actualPerMinute: status.rate.mul(60).toNumber() }
    })
    assert.ok(detail.factor > 0); checks.push({ case: id, ...detail })
    if (['winding', 'parallel', 'mixer', 'closed'].includes(id)) await page.screenshot({ path: resolve(out, `${id}-zh.png`) })
    console.log(id, detail.factor.toFixed(3))
  }
  assert.ok(checks.find(x => x.case === 'parallel').factor > checks.find(x => x.case === 'concentrated').factor)
  assert.ok(checks.find(x => x.case === 'mixer').factor > checks.find(x => x.case === 'separate').factor)
  assert.ok(checks.find(x => x.case === 'winding').relations.some(r => r.kind === 'annulus'))
  assert.ok(!checks.find(x => x.case === 'shortcut').relations.some(r => r.kind === 'annulus'))
  await page.locator('[data-case="parallel"]').click(); await ready()
  await page.getByRole('button', { name: /轮转对应/ }).click()
  assert.ok(await page.evaluate(() => window.inkProcessingFixture.studio.getState().focusShapes.length > 0))
  await page.getByRole('button', { name: '取消定位', exact: true }).click()
  checks.push({ case: 'geometric relation highlights actual source strokes' })
  const before = await page.evaluate(async () => {
    const f = window.inkProcessingFixture, st = f.studio.getState(), { paintInterval } = await import('/src/core/ink/pigment.ts')
    f.game.setNodeCfg(f.dyer, { auto: 0 }); f.game.setNodeCfg(f.mixer, { auto: 0 })
    const doc = { ...st.doc, shapes: st.doc.shapes.map(s => paintInterval(s, 0, 1, { water: 1 })) }
    const bill = f.game.inkEditBill(st.doc, doc), water = f.game.state.res['ink.water'].toNumber()
    st.commit(doc, []); return { bill, water }
  })
  await ready()
  assert.equal(await page.evaluate(() => window.inkProcessingFixture.game.state.res['ink.water'].toNumber()), before.water)
  await page.locator('[data-guide="save"]').click()
  assert.ok(Math.abs(await page.evaluate(() => window.inkProcessingFixture.game.state.res['ink.water'].toNumber()) - before.water + before.bill['ink.water']) < 1e-6)
  checks.push({ case: 'draft preview is free; save pays retained pigment', bill: before.bill })
  for (const id of ['generator', 'amplifier']) {
    await page.locator(`[data-case="${id}"]`).click()
    await page.waitForFunction(() => window.inkProcessingFixture.studio.getState().solveReady && document.querySelector('[data-guide="analysis"][aria-busy="false"]'))
    await settle(); const panel = page.locator('[data-guide="analysis"]')
    assert.ok((await panel.innerText()).includes('围合')); await page.screenshot({ path: resolve(out, `${id}-zh.png`) })
    checks.push({ case: `${id} native analysis shares geometry rules`, text: (await panel.innerText()).slice(0, 1800) })
  }
  for (const locale of ['zh-CN', 'en-US']) {
    await page.locator('[data-case="parallel"]').click(); await ready()
    await page.evaluate(locale => window.inkProcessingFixture.ui.getState().setSettings({ locale, fontScale: 1.5 }), locale)
    await settle(); const panel = page.getByTestId('processing-analysis')
    const size = await panel.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth }))
    assert.ok(size.content <= size.width + 1); await page.screenshot({ path: resolve(out, `analysis-${locale}-150.png`) })
    checks.push({ case: `analysis ${locale} 150%`, size })
    await page.evaluate(() => window.inkProcessingFixture.ui.getState().focusCodex('wiki:ink-processing'))
    await page.locator('[data-wiki-entry="ink-processing"]').click()
    const section = page.locator('#wiki-ink-processing-coating').locator('..')
    await section.waitFor(); await section.evaluate(el => el.scrollIntoView({ block: 'start' })); await settle()
    const text = await section.innerText(); assert.ok(text.includes('8') && text.includes('3') && !text.includes('{processing'))
    await page.screenshot({ path: resolve(out, `wiki-${locale}-150.png`) }); checks.push({ case: `wiki ${locale} 150%`, text })
  }
  await page.evaluate(() => window.inkProcessingFixture.load('mixer')); await ready()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('[data-sheet="studio"] .m-sheet-tab').click(); await settle()
  const body = page.getByTestId('processing-analysis'), mobile = await body.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth, height: el.clientHeight }))
  assert.ok(mobile.content <= mobile.width + 1 && mobile.height > 100)
  await body.evaluate(el => { el.scrollTop = el.scrollHeight }); await settle()
  const wiki = body.locator('button').last(), wb = await wiki.boundingBox(), bb = await body.boundingBox()
  assert.ok(wb.y >= bb.y && wb.y + wb.height <= bb.y + bb.height + 1)
  await page.screenshot({ path: resolve(out, 'mobile-en-US-150.png') }); checks.push({ case: 'mobile en-US 150% scroll reaches footer', mobile })
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'browser.json'), JSON.stringify({ checks, errors }, null, 2) + '\n')
  console.log('Verified', checks.length, 'browser checks')
} catch (error) {
  await page.screenshot({ path: resolve(scratch, 'failure.png') }).catch(() => {})
  console.error('Browser errors:', errors); throw error
} finally { await browser.close() }
