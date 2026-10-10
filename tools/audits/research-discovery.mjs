import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const out = resolve('docs/reviews/2026-10-10/research-discovery')
mkdirSync(out, { recursive: true })
const base = process.env.SIGILWRIGHT_AUDIT_URL ?? 'http://127.0.0.1:5197'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const report = []
try {
 for (const locale of ['zh', 'en']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${base}/tests/fixtures/research-discovery.html?locale=${locale}`, { waitUntil: 'domcontentloaded' })
  await page.locator('.studio-canvas').waitFor()
  await page.waitForTimeout(500)
  const before = JSON.parse(await page.locator('[data-fixture="snapshot"]').textContent())
  assert.equal(before.discovered, false)
  const canvas = await page.locator('.studio-canvas').boundingBox()
  const radius = Math.min(canvas.width, canvas.height) * .42 * .7
  const vertices = Array.from({length: 5}, (_, i) => ({ x: canvas.x + canvas.width / 2 + radius * Math.cos(i * 2 * Math.PI / 5), y: canvas.y + canvas.height / 2 - radius * Math.sin(i * 2 * Math.PI / 5) }))
  for (let i = 0; i < 5; i++) {
   const a = vertices[i], b = vertices[(i + 1) % 5]
   await page.mouse.move(a.x, a.y); await page.mouse.down()
   await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.up()
  }
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).discovered, null, { timeout: 15000 })
  const found = JSON.parse(await page.locator('[data-fixture="snapshot"]').textContent())
  assert.equal(found.discoveryEvents, 1)
  assert.equal(found.shapes, 5); assert.equal(found.discount, .5)
  assert.equal(found.visible, false); assert.equal(found.aether, 0)
  assert.ok(Math.abs(Number(found.cost) / Number(before.cost) - .5) < 1e-12)
  await page.addStyleTag({ content: '[data-fixture="snapshot"] { display: none; }' })
  await page.locator('[data-observed-rule="core.pent"]').waitFor()
  await page.waitForTimeout(1200)
  await page.locator('[data-observed-rule="core.pent"]').hover()
  const highlights = await page.evaluate(async () => (await import('/src/ui/studio/studioStore.ts')).useStudio.getState().focusShapes)
  assert.equal(highlights.length, 5)
  await page.addStyleTag({content: '.fixture-controls { visibility: hidden; }'})
  await page.screenshot({ path: `${out}/${locale}-desktop-drawing.png` })
  await page.addStyleTag({content: '.fixture-controls { visibility: visible; }'})
  await page.mouse.move(10, 10)
  assert.equal(await page.evaluate(async () => (await import('/src/ui/studio/studioStore.ts')).useStudio.getState().focusShapes?.length ?? 0), 0)
  const toast = page.locator('.toast').filter({ hasText: locale === 'zh' ? '首次研究费用减半' : 'first research cost' })
  assert.ok(await toast.count() > 0)
  await toast.first().locator('.toast-main + button').click()
  await page.locator('[data-research-discovery="r.pent"]').waitFor()
  while (await page.locator('.toast-x').count()) await page.locator('.toast-x').first().click()
  assert.equal(await page.locator('[data-research="r.pent"]').isDisabled(), true)
  await page.locator('[data-fixture="studio"]').click()
  await page.locator('[data-observed-rule="core.pent"]').click()
  await page.locator('[data-research-discovery="r.pent"]').waitFor()
  assert.equal(JSON.parse(await page.locator('[data-fixture="snapshot"]').textContent()).discoveryEvents, 1)
  await page.addStyleTag({content: '.fixture-controls { visibility: hidden; }'})
  await page.waitForTimeout(350)
  await page.screenshot({ path: `${out}/${locale}-desktop-locked.png` })
  await page.setViewportSize({width: 390, height: 844})
  await page.evaluate(async () => {
   const {useUI} = await import('/src/ui/store.ts')
   useUI.setState(s => ({settings: {...s.settings, fontScale: 1.5}}))
  })
  await page.waitForTimeout(500)
  await page.locator('[data-sheet="codex"] .m-sheet-tab').click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/${locale}-mobile-font150-locked.png` })
  await page.locator('.cx-d-content').evaluate(el => {
   const badge = el.querySelector('.cx-discovery-info')
   el.scrollTop += badge.getBoundingClientRect().top - el.getBoundingClientRect().top - 8
  })
  await page.screenshot({path: `${out}/${locale}-mobile-font150-conditions.png`})
  await page.locator('.cx-d-content').evaluate(el => {
   const condition = el.querySelector('.cx-discovery-lock')
   el.scrollTop += condition.getBoundingClientRect().top - el.getBoundingClientRect().top - 8
  })
  await page.screenshot({path: `${out}/${locale}-mobile-font150-stage.png`})
  const dimensions = await page.locator('.cx-d-content').evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth, bottom: el.getBoundingClientRect().bottom }))
  const purchase = await page.locator('[data-research="r.pent"]').boundingBox()
  assert.ok(purchase.y >= 0 && purchase.y + purchase.height <= 844)
  assert.ok(dimensions.scroll <= dimensions.client + 1)
  await page.addStyleTag({content: '.fixture-controls { visibility: visible; }'})
  await page.locator('[data-fixture="stage3"]').click()
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).ready)
  assert.equal(await page.locator('[data-research="r.pent"]').isEnabled(), true)
  await page.locator('[data-research="r.pent"]').click()
  await page.waitForFunction(() => JSON.parse(document.querySelector('[data-fixture="snapshot"]').textContent).bought)
  const paid = JSON.parse(await page.locator('[data-fixture="snapshot"]').textContent())
  assert.equal(paid.discount, 1)
  assert.equal(await page.locator('[data-research-discovery="r.pent"]').count(), 0)
  await page.addStyleTag({content: '.fixture-controls { visibility: hidden; }'})
  await page.screenshot({path: `${out}/${locale}-mobile-font150-purchased.png`})
  report.push({locale, before, found, paid, dimensions, purchase, errors})
  assert.deepEqual(errors, [])
  await page.close()
 }
 writeFileSync(`${out}/browser-results.json`, JSON.stringify(report, null, 2))
 console.log(JSON.stringify(report, null, 2))
} finally { await browser.close() }
