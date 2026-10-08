import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'

// Reuses an installed Chromium browser; this is functional/cost validation, not Gecko acceptance.
// node browser-check.mjs baseline|optimized [port] [output.json]
const [mode = 'optimized', port = '5187', output] = process.argv.slice(2)
assert(['baseline', 'optimized'].includes(mode), 'Choose baseline or optimized')
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--disable-gpu'] })
const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 })
const errors = [], base = `http://127.0.0.1:${port}`
context.on('page', page => page.on('pageerror', error => errors.push(String(error))))
try {
  const page = await context.newPage()
  await page.goto(`${base}/tests/fixtures/tiled-repaint.html`)
  await page.getByRole('button', { name: '验证重绘' }).click()
  await page.waitForFunction(() => window.repaintResult !== undefined || window.repaintFailure !== undefined, undefined, { timeout: 60000 })
  const failure = await page.evaluate(() => window.repaintFailure)
  if (failure) throw new Error(failure)
  const repaint = await page.evaluate(() => window.repaintResult)
  assert.equal(repaint.allBuffersReleased, true)
  assert.equal(repaint.beforeUnmount.errors, 0)
  assert(repaint.rows.every(row => row.changedBytes === 0))
  if (mode === 'optimized') {
    assert(repaint.rows.filter(row => row.stage.startsWith('hover-')).every(row => row.sameCanvas && row.canvasCopies === 0 && row.allocations === 1))
    assert.equal(repaint.beforeUnmount.allocations, 3)
    assert.equal(repaint.beforeUnmount.canvasCopies, 2)
    assert.equal(repaint.rows.find(row => row.stage === 'replace-partial-frame').cancelledPartialFrame, true)
  }
  const studio = await context.newPage()
  await studio.goto(`${base}/tests/fixtures/analysis-hover.html`)
  await studio.getByRole('button', { name: '后台解析法阵', exact: true }).click()
  await studio.waitForFunction(() => document.querySelector('[data-nested-renderer="studio-worker"]')?.getAttribute('data-state') === 'ready' && document.querySelectorAll('.studio-analysis .an-line:not(.hint)').length >= 4)
  await studio.waitForTimeout(700)
  const readCounts = () => studio.locator('[data-testid="hover-counts"]').evaluate(el => JSON.parse(el.textContent))
  const before = await readCounts()
  await studio.evaluate(() => { window.initialPaintCanvas = document.querySelector('[data-nested-renderer="studio-worker"] canvas') })
  const rows = studio.locator('.studio-analysis .an-line:not(.hint)')
  const hover = []
  for (let i = 0; i < Math.min(await rows.count(), 6); i++) {
    const row = rows.nth(i)
    await row.hover()
    await studio.waitForTimeout(400)
    const item = await studio.evaluate(() => ({ name: document.querySelector('.an-line.focus .an-name')?.textContent,
      tooltip: document.querySelector('.tip')?.textContent, sameCanvas: window.initialPaintCanvas === document.querySelector('[data-nested-renderer="studio-worker"] canvas'),
      highlights: [...document.querySelectorAll('.shape-hi')].map(p => ({ filter: getComputedStyle(p).filter, strokeWidth: p.getAttribute('stroke-width'), opacity: p.getAttribute('stroke-opacity') })),
      pointRings: document.querySelector('[data-rule-points]')?.getAttribute('d') ?? null }))
    hover.push(item)
    assert(item.name && item.tooltip)
    if (mode === 'optimized') { assert.equal(item.sameCanvas, true); assert(item.highlights.every(p => p.filter === 'none' && p.strokeWidth === '1.6')) }
    await studio.mouse.move(12, 12)
    await studio.waitForTimeout(250)
  }
  const after = await readCounts()
  assert.equal(after.analyses, before.analyses)
  assert.equal(after.editorRenders, before.editorRenders)
  const geometryJobs = c => c.jobs - c.paintJobs - c.paintCancels
  assert.equal(geometryJobs(after), geometryJobs(before), 'Hover must not send geometry Worker requests')
  assert.equal(after.canvasReplaced, before.canvasReplaced)
  assert.equal(after.panelReplaced, before.panelReplaced)
  assert.equal(after.errors, 0)
  assert.equal(errors.length, 0, errors.join('\n'))
  const result = { mode, browserMode: 'Edge headless with --disable-gpu for deterministic pixel comparison', repaint, hover: { before, after, rows: hover }, errors }
  const json = JSON.stringify(result, null, 2) + '\n'
  if (output) await fs.writeFile(output, json)
  console.log(JSON.stringify({ mode, repaint: repaint.beforeUnmount, pixelsEqual: true, buffersReleased: repaint.allBuffersReleased, hoverRows: hover.length, analyses: [before.analyses, after.analyses], editorRenders: [before.editorRenders, after.editorRenders] }))
} finally { await context.close(); await browser.close() }
