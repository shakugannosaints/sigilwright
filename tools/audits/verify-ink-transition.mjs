import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-10/ink-transition')
mkdirSync(out, { recursive: true })
const scratch = 'F:/temp/codex/sigilwright-ink-transition-browser'
mkdirSync(scratch, { recursive: true })
const url = 'http://127.0.0.1:3013/tests/fixtures/ink-transition.html'
const browser = await chromium.launch({ executablePath: process.env.SW_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const results = [], errors = []
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
  recordVideo: { dir: scratch, size: { width: 1440, height: 900 } } })
const page = await context.newPage()
page.on('pageerror', e => errors.push(String(e)))
const state = () => page.evaluate(() => window.inkTransitionFixture.snapshot())
async function boot(suffix = '') {
  await page.goto(url + suffix)
  await page.waitForFunction(() => !!window.inkTransitionFixture)
  await page.evaluate(() => window.inkTransitionFixture.ui.getState().setSettings({ music: 0, sfx: 0 }))
  await page.evaluate(() => window.inkTransitionFixture.prepare())
  await page.waitForFunction(() => window.inkTransitionFixture.studio.getState().solveReady)
}
async function start() {
  await page.evaluate(() => window.inkTransitionFixture.trigger())
  await page.locator('.ink-transition').waitFor()
  console.log('sequence started')
}
try {
  await boot()
  await page.screenshot({ path: resolve(out, '01-before.png') })
  await start()
  const initial = await state()
  assert.deepEqual(initial.nodes, ['condenser', 'ink-source']); assert.equal(initial.raw, '1')
  assert.equal(initial.research, 0); assert.equal(initial.pending, 1)
  assert.equal(initial.modal, undefined)
  const heldTime = initial.time
  await page.waitForFunction(() => document.querySelector('.ink-frozen .res-amt')?.textContent === '+∞')
  await page.screenshot({ path: resolve(out, '02-infinity.png') })
  assert.equal((await state()).raw, '1'); assert.equal((await state()).time, heldTime)
  assert.equal(await page.locator('.app-root').first().getAttribute('inert'), '')
  await page.keyboard.press('Control+s'); await page.keyboard.press('Delete')
  assert.equal((await state()).source, initial.source)
  await page.waitForFunction(() => document.querySelector('.ink-transition')?.getAttribute('data-phase') === 'fracture')
  await page.waitForTimeout(220)
  await page.screenshot({ path: resolve(out, '03-fracture.png') })
  await page.waitForFunction(() => document.querySelector('.ink-transition')?.getAttribute('data-phase') === 'array')
  await page.waitForTimeout(700)
  await page.screenshot({ path: resolve(out, '04-array.png') })
  await page.waitForFunction(() => document.querySelector('.ink-transition')?.getAttribute('data-phase') === 'color')
  await page.waitForTimeout(2500)
  await page.screenshot({ path: resolve(out, '05-colors.png') })
  await page.waitForTimeout(1300)
  await page.screenshot({ path: resolve(out, '06-vortex.png') })
  await page.waitForFunction(() => document.querySelector('.ink-transition')?.getAttribute('data-phase') === 'return')
  await page.waitForTimeout(1800)
  await page.screenshot({ path: resolve(out, '07-return.png') })
  await page.waitForFunction(() => window.inkTransitionFixture.snapshot().modal === 'ink-entry')
  const arrived = await state()
  assert.equal(arrived.raw, '1'); assert.equal(arrived.time, heldTime)
  assert.deepEqual(arrived.nodes, ['condenser', 'ink-source'])
  assert.ok(Object.entries(arrived.wallet).every(([id, value]) => value === (id === 'ink.raw' ? '1' : '0')))
  await page.waitForTimeout(350)
  await page.screenshot({ path: resolve(out, '08-arrival.png') })
  await page.getByRole('button', { name: '继续探索', exact: true }).click()
  await page.locator('.ink-restart').waitFor()
  assert.equal((await state()).pending, undefined)
  await page.screenshot({ path: resolve(out, '09-restart.png') })
  const rate = await page.evaluate(() => window.inkTransitionFixture.restoreSource())
  assert.notEqual(rate, '0')
  await page.locator('.ink-restart').waitFor({ state: 'hidden' })
  results.push({ case: 'full-native-save', initial, arrived, restoredManaRate: rate })
  console.log('full sequence passed')

  await boot(); await start(); await page.getByRole('button', { name: /跳过演出/ }).click()
  assert.equal((await state()).modal, 'ink-entry'); assert.equal((await state()).raw, '1')
  results.push({ case: 'button-skip', passed: true })
  await boot(); await start(); await page.keyboard.press('Escape')
  assert.equal((await state()).modal, 'ink-entry'); assert.equal((await state()).raw, '1')
  results.push({ case: 'escape-skip', passed: true })
  await boot(); await start(); await page.waitForTimeout(1000); await page.reload()
  await page.waitForFunction(() => !!window.inkTransitionFixture)
  await page.waitForFunction(() => window.inkTransitionFixture.snapshot().modal === 'ink-entry')
  const reloaded = await state()
  assert.equal(reloaded.transition, false); assert.equal(reloaded.raw, '1')
  assert.deepEqual(reloaded.nodes, ['condenser', 'ink-source'])
  results.push({ case: 'reload-during-sequence', state: reloaded })

  for (const variant of [
    { name: 'reduced-motion', width: 1280, height: 800, settings: { reduceMotion: true } },
    { name: 'phone', width: 390, height: 844, settings: { reduceMotion: false, layout: 'auto' } },
    { name: 'english-large-font', width: 1000, height: 750, settings: { reduceMotion: false, locale: 'en-US', fontScale: 1.5 } },
  ]) {
    await page.setViewportSize({ width: variant.width, height: variant.height }); await boot()
    await page.evaluate(s => window.inkTransitionFixture.ui.getState().setSettings(s), variant.settings)
    await start()
    if (variant.name === 'reduced-motion') {
      assert.equal(await page.locator('.ink-transition').getAttribute('data-reduced'), 'true')
      await page.waitForFunction(() => !window.inkTransitionFixture.snapshot().transition, undefined, { timeout: 5000 })
    } else if (variant.name === 'phone') {
      await page.waitForFunction(() => document.querySelector('.ink-transition')?.getAttribute('data-phase') === 'color')
      await page.waitForTimeout(1900)
      await page.screenshot({ path: resolve(out, 'phone-color.png') })
      await page.getByRole('button', { name: /跳过演出/ }).click()
    } else await page.keyboard.press('Escape')
    await page.waitForFunction(() => window.inkTransitionFixture.snapshot().modal === 'ink-entry')
    await page.waitForTimeout(350)
    await page.screenshot({ path: resolve(out, `${variant.name}.png`) })
    const dialog = page.locator('.ink-entry')
    const bounds = await dialog.boundingBox()
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= variant.width + 1 && bounds.y >= 0 && bounds.y + bounds.height <= variant.height + 1)
    const confirm = dialog.locator('.modal-acts button'), confirmBounds = await confirm.boundingBox()
    assert.ok(confirmBounds && confirmBounds.y >= bounds.y && confirmBounds.y + confirmBounds.height <= bounds.y + bounds.height)
    assert.equal((await state()).raw, '1')
    await confirm.click()
    await page.locator('.ink-restart').waitFor()
    await page.locator('.ink-restart button').click()
    if (variant.name === 'phone') await page.locator('[data-sheet="bp"].open').waitFor()
    else assert.equal(await page.locator('[data-panel="blueprint.left"]').getAttribute('data-collapsed'), 'false')
    results.push({ case: variant.name, bounds, passed: true })
  }
  assert.deepEqual(errors, [])
} finally {
  const video = page.video(); await context.close()
  if (video) await video.saveAs(resolve(scratch, 'sequence-and-checks.webm'))
  await browser.close()
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ results, errors }, null, 2) + '\n')
}
console.log(JSON.stringify({ passed: results.length, out, errors }, null, 2))
