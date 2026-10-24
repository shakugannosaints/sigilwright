import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const baseline = process.argv[2] ?? 'http://127.0.0.1:5196'
const candidate = process.argv[3] ?? 'http://127.0.0.1:5195'
const out = path.resolve(process.argv[4] ?? 'F:/temp/codex/sigilwright-mobile-performance')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const rows = []
try {
  for (const [label, base] of [['baseline', baseline], ['candidate', candidate]]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
    await silenceBrowserContext(context)
    const page = await context.newPage()
    await page.goto(`${base}/tests/fixtures/mobile-subarray.html?dense`)
    await page.locator('[data-tool=sub]').tap()
    await page.locator('.sub-pick-row').filter({ hasText: '嵌套子阵' }).tap()
    await page.locator('.studio-canvas').tap({ position: { x: 195, y: 210 } })
    await page.waitForSelector('[data-nested-renderer=worker][data-state=ready]', { timeout: 45000 })
    await page.evaluate(() => {
      window.panTimings = []
      const starts = new WeakMap()
      document.addEventListener('pointermove', e => starts.set(e, performance.now()), true)
      document.addEventListener('pointermove', e => { const at = starts.get(e); if (at !== undefined) window.panTimings.push(performance.now() - at) })
    })
    const before = await page.evaluate(() => ({ doc: JSON.stringify(window.mobileSubarrayHarness.useStudio.getState().doc), solves: window.mobileSubarrayHarness.mainSolves.length }))
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const trials = []
    for (let trial = 0; trial < 3; trial++) {
      await page.evaluate(() => { window.panTimings = [] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: 130, y: 300 }, { id: 2, x: 240, y: 300 }] })
      for (let i = 1; i <= 24; i++) {
        const x = 12 * Math.sin(i / 4), y = 10 * Math.cos(i / 4)
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: 130 + x, y: 300 + y }, { id: 2, x: 240 + x, y: 300 + y }] })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      const times = await page.evaluate(() => window.panTimings)
      times.sort((a, b) => a - b)
      trials.push({ events: times.length, p50: times[Math.floor(times.length * .5)] ?? 0, p95: times[Math.floor(times.length * .95)] ?? 0 })
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    await page.waitForSelector('[data-nested-renderer=worker][data-state=ready]', { timeout: 45000 })
    const after = await page.evaluate(() => ({ doc: JSON.stringify(window.mobileSubarrayHarness.useStudio.getState().doc), solves: window.mobileSubarrayHarness.mainSolves.length,
      pixels: Number(document.querySelector('[data-pixels]')?.getAttribute('data-pixels')), paintMs: Number(document.querySelector('[data-paint-ms]')?.getAttribute('data-paint-ms')) }))
    assert.equal(after.doc, before.doc)
    assert.equal(after.solves, before.solves, 'Camera input must reuse geometry analysis')
    assert(after.pixels <= 4 * 1024 * 1024)
    rows.push({ label, trials, pixels: after.pixels, paintMs: after.paintMs, additionalMainSolves: after.solves - before.solves })
    await context.close()
  }
  await writeFile(path.join(out, 'pan-performance.json'), JSON.stringify({ browser: browser.version(), cpuThrottle: 4, dpr: 3, rows }, null, 2))
  console.log(JSON.stringify(rows))
} finally { await browser.close() }
