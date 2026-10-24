import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5184'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-mobile-subarray')
const record = process.argv.includes('--record')
await mkdir(out, { recursive: true })
const temp = await mkdtemp(path.join(process.platform === 'win32' ? 'F:/temp/codex/' : os.tmpdir(), 'mobile-subarray-browser-'))
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp
let browser
const rows = []
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
  for (const scenario of ['normal', 'no-offscreen', 'drawing-failure', 'drawing-load-failure', 'drawing-runtime-failure', 'economy-failure', 'library-failure']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
    await silenceBrowserContext(context)
    const page = await context.newPage(), errors = [], globalErrors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(scenario => {
      window.addEventListener('error', event => { (window.auditGlobalErrors ??= []).push(event.message) })
      if (scenario === 'no-offscreen') Object.defineProperty(window, 'OffscreenCanvas', { value: undefined })
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(url, options) {
          const drawing = String(url).includes('nested.worker')
          const fail = scenario.startsWith('drawing-') && drawing
            || scenario === 'economy-failure' && options?.name === 'economy'
            || scenario === 'library-failure' && options?.name === 'library'
          const script = scenario === 'drawing-runtime-failure'
            ? `self.onmessage = event => { if (event.data.kind === 'render') throw new Error('audit ${scenario}') }`
            : `throw new Error('audit ${scenario}')`
          const workerURL = !fail ? url : scenario === 'drawing-load-failure' && drawing ? new URL('/__audit_missing_worker.js', location.href)
            : URL.createObjectURL(new Blob([script], { type: 'text/javascript' }))
          super(workerURL, options)
        }
      }
    }, scenario)
    await page.goto(`${base}/tests/fixtures/mobile-subarray.html${scenario.startsWith('drawing-') || scenario === 'no-offscreen' ? '?dense' : ''}`)
    await page.waitForFunction(() => window.mobileSubarrayHarness)
    await page.waitForFunction(() => window.mobileSubarrayHarness.guard.failed || document.querySelector('.studio-canvas'))
    await page.waitForTimeout(500)
    const designsBefore = await page.evaluate(() => JSON.stringify(window.mobileSubarrayHarness.g.state.designs))
    let placed = false, continued = false
    if (!(await page.evaluate(() => window.mobileSubarrayHarness.guard.failed))) {
      if (scenario === 'library-failure') {
        await page.waitForTimeout(500)
      } else {
        await page.locator('[data-tool="sub"]').tap()
        await page.locator('.sub-pick-row').filter({ hasText: '嵌套子阵' }).waitFor()
        await page.locator('.sub-pick-row').filter({ hasText: '嵌套子阵' }).tap()
        await page.locator('.studio-canvas').tap({ position: { x: 195, y: 210 } })
        placed = true
        if (scenario === 'no-offscreen' || scenario.startsWith('drawing-')) {
          await page.waitForFunction(() => window.mobileSubarrayHarness.guard.failed || document.querySelector('.studio-canvas image'))
        }
        await page.waitForTimeout(400)
      }
      if (!(await page.evaluate(() => window.mobileSubarrayHarness.guard.failed))) {
        await page.evaluate(() => window.mobileSubarrayHarness.useStudio.getState().setTool('circle'))
        await page.locator('.studio-canvas').tap({ position: { x: 160, y: 300 } })
        continued = await page.evaluate(() => window.mobileSubarrayHarness.useStudio.getState().doc.shapes.some(s => s.prim === 'circle'))
        await page.waitForFunction(() => window.mobileSubarrayHarness.guard.failed || window.mobileSubarrayHarness.useStudio.getState().solveReady
          || document.querySelector('.studio-stage[data-solve-error="true"]'))
      }
    }
    const state = await page.evaluate(() => ({ failed: window.mobileSubarrayHarness.guard.failed,
      shapes: window.mobileSubarrayHarness.useStudio.getState().doc.shapes.length,
      globalErrors: window.auditGlobalErrors ?? [], mainSolves: window.mobileSubarrayHarness.mainSolves,
      solveReady: window.mobileSubarrayHarness.useStudio.getState().solveReady,
      localError: document.querySelector('.studio-stage')?.getAttribute('data-solve-error'),
      designsAfter: JSON.stringify(window.mobileSubarrayHarness.g.state.designs),
      images: document.querySelectorAll('.studio-canvas image').length }))
    const designsUnchanged = state.designsAfter === designsBefore
    delete state.designsAfter
    globalErrors.push(...state.globalErrors)
    await page.screenshot({ path: path.join(out, `${scenario}.png`) })
    rows.push({ scenario, placed, continued, ...state, errors, globalErrors, designsUnchanged })
    await context.close()
  }
  await writeFile(path.join(out, 'results.json'), JSON.stringify({ browser: browser.version(), viewport: [390, 844], dpr: 3, rows }, null, 2))
  console.log(JSON.stringify(rows.map(({ scenario, placed, continued, failed, errors, globalErrors, images }) => ({ scenario, placed, continued, failed, errors, globalErrors, images })), null, 2))
  if (!record) for (const row of rows) {
    assert.equal(row.failed, false, `${row.scenario}: global recovery must stay inactive`)
    assert.equal(row.continued, true, `${row.scenario}: touch editing must remain available`)
    assert.equal(row.designsUnchanged, true, `${row.scenario}: saved drawings must stay unchanged`)
    if (row.scenario === 'economy-failure') assert.equal(row.localError, 'true', 'Failed economic analysis must keep its local error state')
    else assert.equal(row.solveReady, true, `${row.scenario}: analysis must settle after editing`)
    if (row.scenario === 'no-offscreen' || row.scenario.startsWith('drawing-')) assert(row.images > 0, `${row.scenario}: bitmap fallback must appear`)
    assert.deepEqual(row.errors, [], `${row.scenario}: uncaught errors`)
    assert.deepEqual(row.globalErrors, [], `${row.scenario}: errors escaped the Worker client`)
  }
} finally {
  await browser?.close()
  const expectedBase = path.resolve(process.platform === 'win32' ? 'F:/temp/codex' : os.tmpdir())
  assert.equal(path.dirname(temp), expectedBase)
  assert(path.basename(temp).startsWith('mobile-subarray-browser-'))
  await rm(temp, { recursive: true, force: true })
}
