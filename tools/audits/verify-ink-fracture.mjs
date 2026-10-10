import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve('docs/reviews/2026-10-10/ink-fracture')
const scratch = 'F:/temp/codex/sigilwright-ink-fracture-recording'
mkdirSync(out, { recursive: true }); mkdirSync(scratch, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.SW_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const errors = [], results = []
const url = 'http://127.0.0.1:3013/tests/fixtures/ink-transition.html'
async function boot(context) {
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(url)
  await page.waitForFunction(() => !!window.inkTransitionFixture)
  await page.evaluate(() => window.inkTransitionFixture.ui.getState().setSettings({ music: 0, sfx: 0 }))
  await page.waitForFunction(() => window.inkTransitionFixture.studio.getState().solveReady)
  return page
}
const state = page => page.evaluate(() => window.inkTransitionFixture.snapshot())
async function start(page) {
  await page.evaluate(() => window.inkTransitionFixture.trigger())
  await page.locator('.ink-transition').waitFor()
  return state(page)
}
async function hold(page, name) {
  await page.waitForFunction(() => document.querySelector('.ink-transition')?.dataset.phase === 'fracture')
  // The broken pane must remain aligned before detaching, rather than starting
  // as flying triangles. Inspect its actual compositor transforms.
  assert.equal(await page.locator('.ink-shard').count(), 26)
  const aligned = await page.locator('.ink-shard').evaluateAll(nodes => nodes.every(node => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(node).transform)
    return matrix.isIdentity && getComputedStyle(node).opacity === '1'
  }))
  assert.ok(aligned)
  await page.waitForTimeout(100)
  await page.screenshot({ path: resolve(out, `${name}-hold.png`) })
}
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1,
    recordVideo: { dir: scratch, size: { width: 1440, height: 900 } } })
  const origin = Date.now(), page = await boot(context)
  const beginning = (Date.now() - origin) / 1000, initial = await start(page)
  await hold(page, 'desktop')
  await page.waitForFunction(() => [...document.querySelectorAll('.ink-shard')].some(node => Number(getComputedStyle(node).opacity) < .95))
  await page.screenshot({ path: resolve(out, 'desktop-falling.png') })
  await page.waitForFunction(() => window.inkTransitionFixture.snapshot().modal === 'ink-entry')
  assert.equal(await page.locator('.ink-shard').count(), 0)
  const arrived = await state(page)
  assert.equal(arrived.time, initial.time); assert.equal(arrived.raw, '1')
  assert.deepEqual(arrived.nodes, ['condenser', 'ink-source']); assert.equal(arrived.pending, 1)
  await page.waitForTimeout(1800)
  const duration = (Date.now() - origin) / 1000 - beginning, video = page.video()
  await context.close()
  writeFileSync(resolve(scratch, 'recording.json'), JSON.stringify({ start: beginning, duration, path: await video.path() }, null, 2))
  results.push({ case: 'desktop-full-sequence', alignedShards: 26, initial, arrived })
  console.log('Desktop fracture and full arrival passed')

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const mobile = await boot(phone); await start(mobile); await hold(mobile, 'phone')
  await mobile.setViewportSize({ width: 512, height: 844 })
  await mobile.waitForFunction(() => document.querySelector('.ink-glass-surface')?.width === 512)
  assert.equal(await mobile.locator('.ink-shard').count(), 26)
  assert.equal(await mobile.locator('.ink-glass-surface').first().getAttribute('width'), '512')
  await mobile.keyboard.press('Escape')
  assert.equal((await state(mobile)).modal, 'ink-entry'); assert.equal((await state(mobile)).raw, '1')
  results.push({ case: 'phone-resize-and-skip', widths: [390, 512], passed: true })
  await phone.close()

  const reduced = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const quiet = await boot(reduced)
  await quiet.evaluate(() => window.inkTransitionFixture.ui.getState().setSettings({ reduceMotion: true }))
  await start(quiet); assert.equal(await quiet.locator('.ink-transition').getAttribute('data-reduced'), 'true')
  assert.equal(await quiet.locator('.ink-shard').count(), 0)
  await quiet.waitForFunction(() => window.inkTransitionFixture.snapshot().modal === 'ink-entry', undefined, { timeout: 5000 })
  assert.equal((await state(quiet)).raw, '1')
  results.push({ case: 'reduced-motion', passed: true }); await reduced.close()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  writeFileSync(resolve(out, 'results.json'), JSON.stringify({ results, errors }, null, 2) + '\n')
}
console.log(JSON.stringify({ passed: results.length, out, scratch, errors }, null, 2))
