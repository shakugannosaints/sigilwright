import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-10/ink-balance-v2'), scratch = 'F:/temp/codex/ink-balance-v2-browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: process.env.SW_INK_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [], checks = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
const snapshot = () => page.evaluate(() => {
  const { game } = window.inkSupplyFixture
  return { level: game.researchLevel('r.ink.power'), bill: Object.fromEntries(Object.entries(game.researchCost('r.ink.power')).map(([k, v]) => [k, v.toString()])),
    inks: Object.fromEntries(['fire', 'earth', 'water', 'wind'].map(id => [id, game.state.res[`ink.${id}`].toString()])) }
})
try {
  await page.goto(process.env.SW_INK_QA_URL ?? 'http://127.0.0.1:5188/tests/fixtures/ink-world.html')
  await page.getByTestId('ink-state').waitFor()
  await page.getByRole('button', { name: '进入供给验收', exact: true }).click()
  await page.waitForFunction(() => window.inkSupplyFixture.game.state.inkWorld)
  await page.evaluate(() => {
    const { game, ui } = window.inkSupplyFixture, Decimal = game.state.res.mana.constructor
    game.state.res['ink.fire'] = new Decimal(2)
    game.invalidate()
    ui.getState().focusCodex('r.ink.power')
  })
  const buy = page.locator('[data-research="r.ink.power"]'), rows = page.locator('.cx-detail .cx-costs-row:not(.head)')
  await buy.waitFor(); await page.waitForFunction(() => !document.querySelector('[data-research="r.ink.power"]').disabled)
  checks.push({ case: 'first fire bill', ...(await snapshot()), rows: await rows.allTextContents() })
  await buy.click()
  await page.waitForFunction(() => window.inkSupplyFixture.game.researchLevel('r.ink.power') === 1)
  await page.waitForFunction(() => document.querySelector('[data-research="r.ink.power"]').disabled)
  const after = await snapshot()
  assert.equal(after.inks.fire, '0'); assert.equal(after.bill['ink.earth'], '3'); assert.ok(!('ink.fire' in after.bill))
  checks.push({ case: 'rotated earth bill with no stock', ...after, rows: await rows.allTextContents() })
  await page.screenshot({ path: resolve(out, 'research-zh.png') })
  await page.evaluate(() => {
    const { game } = window.inkSupplyFixture, Decimal = game.state.res.mana.constructor
    game.state.res['ink.earth'] = new Decimal(3); game.invalidate()
  })
  await page.waitForFunction(() => !document.querySelector('[data-research="r.ink.power"]').disabled)
  await buy.click()
  await page.waitForFunction(() => window.inkSupplyFixture.game.researchLevel('r.ink.power') === 2)
  const second = await snapshot()
  assert.equal(second.inks.earth, '0'); assert.equal(second.bill['ink.water'], '4')
  checks.push({ case: 'earth paid, water next', ...second })
  await page.evaluate(() => {
    const { ui } = window.inkSupplyFixture
    ui.getState().setSettings({ locale: 'en-US', fontScale: 1.5 })
  })
  await page.waitForFunction(() => document.documentElement.lang === 'en-US')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.match(await page.locator('.cx-d-desc').innerText(), /rotates.*fire, earth, water and wind/)
  // Include the largest nine-currency bill before it is marked completed.
  await page.evaluate(() => {
    const { game } = window.inkSupplyFixture
    game.state.research = game.state.research.filter(id => id !== 'r.ink.mixer'); game.invalidate()
  })
  await page.waitForTimeout(300)
  const geometry = await page.locator('.cx-node').evaluateAll(nodes => nodes.map(node => {
    const a = node.getBoundingClientRect(), costs = node.querySelector('.cx-cost')?.getBoundingClientRect()
    return { id: node.dataset.guide, height: a.height, costBottom: costs?.bottom, bottom: a.bottom, costRight: costs?.right, right: a.right }
  }))
  assert.ok(geometry.every(row => !row.costBottom || row.costBottom <= row.bottom + 1), JSON.stringify(geometry))
  assert.ok(geometry.every(row => !row.costRight || row.costRight <= row.right + 1), JSON.stringify(geometry))
  checks.push({ case: 'english and large font', rows: await rows.allTextContents(), geometry })
  await page.screenshot({ path: resolve(out, 'research-en-150.png') })
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, 'browser.json'), JSON.stringify({ checks, errors, limitation: 'Isolated UI fixture grants normal funds and mixer-entry ink. Purchase deductions and displayed rotation are real; this is not a pacing replay.' }, null, 2) + '\n')
  console.log(JSON.stringify({ checks: checks.length, errors }))
} finally { await browser.close() }
