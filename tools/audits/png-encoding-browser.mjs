import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
const [origin, output] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const result = { browser: 'Edge', errors: [], checks: [] }
try {
  for (const mode of ['worker', 'bitmap-unavailable', 'bitmap-failure', 'unavailable', 'failure', 'load-failure']) {
    const page = await browser.newPage()
    page.on('pageerror', e => result.errors.push(e.message))
    await page.addInitScript(mode => {
      window.pngWorkerCount = 0
      if (mode === 'unavailable') window.OffscreenCanvas = undefined
      if (mode === 'bitmap-unavailable') window.createImageBitmap = undefined
      if (mode === 'bitmap-failure') window.createImageBitmap = async () => { throw new Error('Bitmap copy unavailable') }
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(url, options) { super(options?.name === 'png' && mode === 'load-failure' ? '/tests/fixtures/missing-png-worker.js' : url, options); this.png = options?.name === 'png'; if (this.png) window.pngWorkerCount++ }
        postMessage(data, ...args) { if (this.png && mode === 'failure') data = { ...data, width: 0 }; return super.postMessage(data, ...args) }
      }
    }, mode)
    await page.goto(origin + '/tests/fixtures/png-encoding.html')
    await page.waitForFunction(() => window.pngEncodingHarness)
    const rows = await page.evaluate(() => window.pngEncodingHarness.run())
    const workers = await page.evaluate(() => window.pngWorkerCount)
    for (const row of rows) { assert.equal(row.changed, 0, mode + ': ' + row.scenario); assert.equal(row.maxError, 0) }
    if (mode === 'worker') assert.equal(workers, 2, 'One encoder per isolated instance/global raster queue')
    if (mode === 'unavailable') assert.equal(workers, 0)
    result.checks.push({ mode, workers, rows }); await page.close()
  }
  assert.deepEqual(result.errors, [])
  result.limits = 'Native Edge pixel parity for RGBA/gradient/overlap, SVG non-scaling strokes and nested ray thumbnails. No Firefox or physical-device validation.'
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
} finally { await browser.close() }
