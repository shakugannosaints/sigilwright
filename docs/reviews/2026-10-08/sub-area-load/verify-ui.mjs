import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

// Start Vite on 5188 first. The fixture uses memory storage and never reads player saves.
const url = 'http://127.0.0.1:5188/tests/fixtures/subarray-inspection.html'
assert((await fetch(url)).ok, 'Fixture server is unavailable')
const out = fileURLToPath(new URL('./', import.meta.url))
const temporary = 'F:/temp/codex/sigilwright-sub-area-load-20261008'
mkdirSync(temporary, { recursive: true })
process.env.TEMP = process.env.TMP = temporary
const browser = await chromium.launch({ headless: true, channel: 'msedge' })
const results = [], errors = [], failedResponses = []
try {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(String(error)))
    page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`) })
    page.on('response', response => { if (response.status() >= 400) failedResponses.push({ url: response.url(), status: response.status() }) })
    await page.goto(url)
    await page.locator('button').filter({ hasText: /^面积负载$/ }).waitFor({ timeout: 45000 })
    if (viewport.width < 600) await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
    const row = (layer, label) => layer.locator(':scope > .an-bonus-sources > div').filter({ has: page.getByText(label, { exact: true }) }).locator('span').last()
    for (const choice of ['面积负载', '半径减半', '圆心锚定']) {
      await page.locator('button').filter({ hasText: new RegExp(`^${choice}$`) }).click()
      await page.waitForFunction(() => document.querySelector('.studio-analysis')?.getAttribute('aria-busy') === 'false')
      const detail = page.getByTestId('subarray-breakdown')
      if (!await detail.evaluate(el => el.open)) await detail.locator(':scope > summary').click()
      const root = detail.locator('[data-layer="0"]')
      const rootLoad = await row(root, '本层负载').innerText()
      const referenceLoad = await row(root, '引用负载合计').innerText()
      const branch = detail.locator('.an-sub-branch').first()
      if (!await branch.evaluate(el => el.open)) await branch.locator(':scope > summary').click()
      const child = detail.locator('[data-layer="1"]').first()
      const parentLoad = await row(child, '上层引用负载').innerText()
      const area = await row(child, '上层引用面积系数合计').innerText()
      assert.equal(parentLoad, referenceLoad)
      assert.equal(area, choice === '半径减半' ? '4%' : '16%')
      assert(await detail.innerText().then(text => !text.includes('studio.sub.')))
      results.push({ viewport, choice, rootLoad, referenceLoad, parentLoad, area })
    }
    await page.getByText('上层引用面积系数合计', { exact: true }).first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}${viewport.width}-zh.png` })
    await page.locator('button').filter({ hasText: /^English$/ }).click()
    await page.getByText('Total reference load', { exact: true }).first().waitFor()
    assert(await page.getByTestId('subarray-breakdown').innerText().then(text => text.includes('Reference load in parent')))
    await page.getByText('Total reference area factor in parent', { exact: true }).first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}${viewport.width}-en.png` })
    const overflow = await page.getByTestId('subarray-breakdown').evaluate(el => el.scrollWidth - el.clientWidth)
    assert(overflow <= 1, `Sub-sigil details overflow by ${overflow}px`)
    results.push({ viewport, locale: 'en-US', overflow })
    await context.close()
  }
  writeFileSync(`${out}browser-results.json`, JSON.stringify({ results, errors, failedResponses }, null, 2) + '\n')
  assert.deepEqual(errors, [])
  assert.deepEqual(failedResponses, [])
  console.log(JSON.stringify({ cases: results.length, errors }))
} finally { await browser.close() }
