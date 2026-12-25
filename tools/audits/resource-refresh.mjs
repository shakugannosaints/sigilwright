import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const base = process.argv[2] ?? 'http://127.0.0.1:5187'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/resource-refresh')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1000, height: 700 } })
const results = [], errors = []
page.on('pageerror', error => errors.push(error.message))
const check = (label, ok, detail) => { results.push({ label, ok, detail }); if (!ok) throw Error(label) }
const state = () => page.getByTestId('shell-state').evaluate(el => JSON.parse(el.textContent))
const rates = () => page.locator('.resource-cell').evaluateAll(cells => Object.fromEntries(cells.map(cell => [cell.dataset.res, cell.querySelector('.res-rate').textContent])))
const ratesValues = async () => Object.values(await rates())
const pending = () => page.waitForFunction(() => window.resourceAudit.pending() > 0)
const settle = () => page.waitForTimeout(60)
try {
  await page.goto(base + '/tests/fixtures/resource-refresh.html')
  await pending()
  check('first load is explicitly unresolved', (await ratesValues()).every(rate => rate === '…'))
  await page.evaluate(() => window.resourceAudit.flush()); await settle()
  const initial = await rates()
  check('first result publishes actual rates', Object.values(initial).some(rate => rate !== '…'), initial)
  for (let cycle = 0; cycle < 5; cycle++) {
    if (cycle > 0) { await page.evaluate(() => window.resourceAudit.rebuild()); await pending(); await page.evaluate(() => window.resourceAudit.flush()); await settle() }
    const previous = await rates()
    await page.evaluate(() => window.resourceAudit.autoReforge()); await pending(); await settle()
    const current = await state(), visible = await rates()
    check('reset ' + cycle + ': rates stay visible while reply is delayed', Object.entries(previous).every(([id, rate]) => visible[id] === rate), await rates())
    check('reset ' + cycle + ': stale confirmations are not exposed', !current.current && current.forecasts.length === 0, current)
    await page.evaluate(() => window.resourceAudit.flush()); await settle()
    check('reset ' + cycle + ': current result replaces the retained rates', (await state()).current && (await ratesValues()).every(rate => rate !== '…'), await rates())
  }
  const beforeError = await rates()
  await page.evaluate(() => window.resourceAudit.pin()); await pending()
  await page.evaluate(() => window.resourceAudit.fail()); await settle()
  check('failed refresh retains rates and exposes retry', (await state()).error && JSON.stringify(await rates()) === JSON.stringify(beforeError), await state())
  await page.evaluate(() => document.querySelector('.bp-preview-status button').click()); await pending()
  await page.evaluate(() => window.resourceAudit.replace()); await settle()
  check('switching saves immediately clears old rates', (await ratesValues()).every(rate => rate === '…'), await rates())
  await page.evaluate(() => window.resourceAudit.flush()); await settle()
  check('late old-save reply cannot restore its rates', (await ratesValues()).every(rate => rate === '…'), await rates())
  await pending(); await page.evaluate(() => window.resourceAudit.flush()); await settle()
  check('new save publishes its own rates', (await state()).current && JSON.stringify(await rates()) !== JSON.stringify(beforeError), await rates())
  check('altar produces insight after loading', await page.evaluate(() => window.resourceAudit.connectAltar()))
  await pending()
  await page.waitForFunction(() => /^\+(?:[1-9]|0\.)/.test(document.querySelector('[data-res="insight"] .res-rate')?.textContent ?? ''))
  const producing = await rates()
  await page.evaluate(() => window.resourceAudit.flush()); await settle()
  check('settled production reaches the strip before the worker reply', (await rates()).insight === producing.insight, producing)
  check('no browser runtime errors', errors.length === 0, errors)
  await page.screenshot({ path: resolve(output, 'resource-bar.png') })
} finally {
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ results, errors }, null, 2))
  console.log(JSON.stringify({ checks: results.length, failures: results.filter(result => !result.ok), errors }))
  await browser.close()
}
