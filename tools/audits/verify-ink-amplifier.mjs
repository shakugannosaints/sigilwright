import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-10/ink-amplifier'), scratch = 'F:/temp/codex/ink-amplifier-browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), checks = [], errors = []
await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }))
page.on('pageerror', e => errors.push(e.message))
page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
const settle = () => page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
const ready = () => page.waitForFunction(() => document.querySelector('[data-testid="amplifier-ink-breakdown"][aria-busy="false"]'))
try {
  await page.goto(process.env.SW_INK_QA_URL ?? 'http://127.0.0.1:3013/tests/fixtures/ink-analysis.html?amplifier=1')
  await ready()
  const detail = page.getByTestId('amplifier-ink-breakdown')
  assert.equal(await detail.locator('[data-ink-element]').count(), 9)
  assert.match(await detail.innerText(), /增幅阵色契/)
  await detail.locator('[data-ink-element="fire"]').hover()
  await page.waitForFunction(() => window.inkAnalysisFixture.studio.getState().focusShapes?.length === 3)
  checks.push({ case: 'settled worker and contributing-shape highlight', text: await detail.innerText() })
  await page.screenshot({ path: resolve(out, 'analysis-zh.png') })
  // Free draft and real save must have the same settled gain; saving must pay.
  const before = await page.evaluate(async () => {
    const { game, studio } = window.inkAnalysisFixture
    const { paintInterval } = await import('/src/core/ink/pigment.ts')
    const st = studio.getState(), Decimal = game.state.res.mana.constructor
    game.state.res['ink.water'] = new Decimal(100)
    const original = st.doc, doc = { ...original, shapes: original.shapes.map(s => paintInterval(s, .1, .6, { water: 5 })) }
    const bill = game.inkEditBill(original, doc)
    studio.getState().commit(doc, [])
    return { bill, water: game.state.res['ink.water'].toString() }
  })
  await ready()
  await page.waitForFunction(() => document.querySelector('.an-delta')?.textContent.includes('潮倍率'))
  const preview = await page.evaluate(() => {
    const { game, studio } = window.inkAnalysisFixture, st = studio.getState()
    return { water: game.state.res['ink.water'].toString(), bonus: game.economicForDoc(st.doc, st.designId).amplifierInk }
  })
  assert.equal(preview.water, before.water)
  await page.locator('[data-guide="save"]').click()
  await page.waitForFunction(() => window.inkAnalysisFixture.game.state.res['ink.water'].lt(100))
  await ready()
  const paid = await page.evaluate(() => {
    const { game, studio } = window.inkAnalysisFixture
    return { water: game.state.res['ink.water'].toNumber(), bonus: game.productionShape(studio.getState().designId).economy.amplifierInk }
  })
  assert.equal(paid.water, 100 - before.bill['ink.water']); assert.deepEqual(paid.bonus, preview.bonus)
  checks.push({ case: 'free draft, since-save per-element delta and paid save', before, paid })
  await page.evaluate(() => window.inkAnalysisFixture.ui.setState({ toasts: [] }))
  for (const [locale, fontScale] of [['en-US', 1.5], ['zh-CN', 1.5]]) {
    await page.evaluate(({ locale, fontScale }) => window.inkAnalysisFixture.ui.getState().setSettings({ locale, fontScale }), { locale, fontScale })
    await settle(); await ready()
    const rows = detail.locator('[data-ink-element]')
    for (let i = 0; i < 9; i++) { await rows.nth(i).scrollIntoViewIfNeeded(); assert.ok(await rows.nth(i).isVisible()) }
    const geometry = await rows.evaluateAll(rows => rows.map(row => ({ width: row.clientWidth, content: row.scrollWidth })))
    assert.ok(geometry.every(g => g.content <= g.width + 1), JSON.stringify(geometry))
    checks.push({ case: `analysis ${locale} 150%`, geometry })
    await page.screenshot({ path: resolve(out, `analysis-${locale}-150.png`) })
  }
  await page.evaluate(() => window.inkAnalysisFixture.ui.getState().setView('blueprint'))
  await page.locator('[data-amplifier-element="fire"]').waitFor()
  checks.push({ case: 'blueprint incoming elemental multiplier', text: await page.locator('.bp-node.amp').innerText() })
  await page.screenshot({ path: resolve(out, 'blueprint-zh-150.png') })
  for (const locale of ['zh-CN', 'en-US']) {
    await page.evaluate(locale => {
      window.inkAnalysisFixture.ui.getState().setSettings({ locale, fontScale: 1.5 })
      window.inkAnalysisFixture.ui.getState().focusCodex('wiki:ink-bonus')
    }, locale)
    await page.locator('[data-wiki-entry="ink-bonus"]').click()
    const section = page.locator('#wiki-ink-bonus-amplifier').locator('..')
    await section.waitFor(); await section.evaluate(el => el.scrollIntoView({ block: 'start' })); await settle()
    const text = await section.innerText()
    assert.ok(text.includes('0.025') && text.includes('mₑ') && text.includes('×4'))
    assert.ok(!text.includes('{amplifierInkGain}'))
    await page.screenshot({ path: resolve(out, `wiki-${locale}-150.png`) })
    checks.push({ case: `wiki ${locale} 150%`, text })
  }
  await page.evaluate(() => window.inkAnalysisFixture.load(window.inkAnalysisFixture.ids.plainAmp))
  await page.waitForFunction(() => window.inkAnalysisFixture.studio.getState().solveReady)
  await page.waitForTimeout(300)
  assert.equal(await page.getByTestId('amplifier-ink-breakdown').count(), 0)
  checks.push({ case: 'unpainted amplifier has no colored breakdown' })
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'browser.json'), JSON.stringify({ checks, errors, limitation: 'Isolated memory-only fixture grants resources and ink. Real worker, preview, save payment and UI; not a pacing measurement.' }, null, 2) + '\n')
  console.log(JSON.stringify({ checks: checks.length, errors }))
} catch (error) {
  await page.screenshot({ path: resolve(out, 'failure.png') }).catch(() => undefined)
  console.error(JSON.stringify({ errors, state: await page.locator('[data-testid="ink-analysis-state"]').textContent().catch(() => undefined) }))
  throw error
} finally { await browser.close() }
