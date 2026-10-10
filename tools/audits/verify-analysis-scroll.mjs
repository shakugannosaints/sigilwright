import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const before = process.argv.includes('--before')
const out = resolve('docs/reviews/2026-10-10/analysis-scroll')
const scratch = 'F:/temp/codex/analysis-scroll-browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: process.env.SW_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const errors = [], checks = []
const only = process.argv.find(arg => arg.startsWith('--case='))?.slice(7)
let activePage, activeSpec
const cases = before ? [{ name: 'before', width: 1024, height: 628, locale: 'zh-CN', fontScale: 1.15 }] : [
  { name: 'desktop-zh', width: 1280, height: 900, locale: 'zh-CN', fontScale: 1 },
  { name: 'short-zh', width: 1024, height: 628, locale: 'zh-CN', fontScale: 1.15 },
  { name: 'short-en-large', width: 1024, height: 628, locale: 'en-US', fontScale: 1.5 },
  { name: 'short-zoom', width: 1280, height: 720, locale: 'zh-CN', fontScale: 1.5, uiScale: 1.3 },
  { name: 'landscape', width: 920, height: 420, locale: 'en-US', fontScale: 1.5 },
  { name: 'mobile-zh', width: 390, height: 844, locale: 'zh-CN', fontScale: 1.5 },
  { name: 'mobile-en', width: 390, height: 844, locale: 'en-US', fontScale: 1.5 },
  { name: 'mobile-landscape', width: 844, height: 390, locale: 'zh-CN', fontScale: 1.15, layout: 'mobile' },
]
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
const rects = page => page.evaluate(() => {
  const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height } }
  const page = document.querySelector('.an-sigil-page'), lines = document.querySelector('.an-lines'), changes = document.querySelectorAll('.an-delta-change')
  const last = changes[changes.length - 1].getBoundingClientRect()
  return { panel: rect('.studio-analysis'), tabs: rect('.an-tabs'), page: rect('.an-sigil-page'),
    pageOverflow: getComputedStyle(page).overflowY, scrollTop: page.scrollTop, clientHeight: page.clientHeight, scrollHeight: page.scrollHeight,
    linesHeight: lines.clientHeight, linesOverflow: getComputedStyle(lines).overflowY, changes: changes.length, lastChangeBottom: last.bottom }
})
try {
  for (const spec of cases) {
    if (only && spec.name !== only) continue
    const context = await browser.newContext({ viewport: { width: spec.width, height: spec.height } })
    const page = await context.newPage()
    activePage = page; activeSpec = spec
    page.on('pageerror', e => errors.push(`${spec.name}: ${e}`))
    page.on('console', m => { if (m.type() === 'error') errors.push(`${spec.name}: ${m.text()}`) })
    await page.goto(`${process.env.SW_QA_URL ?? 'http://127.0.0.1:3012'}/tests/fixtures/analysis-scroll.html`)
    await page.waitForFunction(() => window.analysisScrollFixture?.studio.getState().solveReady)
    await page.evaluate(spec => window.analysisScrollFixture.ui.getState().setSettings({
      locale: spec.locale, fontScale: spec.fontScale, uiScale: spec.uiScale ?? 1, layout: spec.layout ?? 'auto',
    }), spec)
    if (spec.width < 720 || spec.layout === 'mobile') await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
    await page.evaluate(() => window.analysisScrollFixture.edit())
    await page.waitForFunction(() => document.querySelector('.studio-analysis')?.getAttribute('aria-busy') === 'false' && document.querySelector('.an-delta-details'))
    await settled(page)
    await page.locator('.an-delta-elements > summary').click()
    await page.locator('.an-delta-details > summary').click()
    await settled(page)
    const expanded = await rects(page)
    assert.ok(expanded.changes >= 10, JSON.stringify(expanded))
    if (before) {
      const delta = page.locator('.an-delta-details')
      const box = await delta.boundingBox()
      await page.mouse.move(box.x + 50, Math.min(box.y + 60, expanded.panel.bottom - 20))
      await page.mouse.wheel(0, 10000); await page.waitForTimeout(150)
      const scrolled = await rects(page)
      assert.ok(scrolled.lastChangeBottom > scrolled.panel.bottom, JSON.stringify(scrolled))
      assert.equal(scrolled.scrollTop, 0)
      checks.push({ case: spec, expanded, scrolled, reproduced: true })
      await page.screenshot({ path: resolve(out, 'before.png') })
      await context.close(); continue
    }
    assert.equal(expanded.pageOverflow, 'auto')
    assert.ok(expanded.clientHeight >= 36)
    assert.ok(expanded.tabs.top >= 0 && expanded.page.bottom <= spec.height + 1, 'Panel outside screen')
    assert.ok(expanded.scrollHeight > expanded.clientHeight)
    assert.equal(expanded.linesOverflow, 'visible')
    await page.evaluate(() => { document.querySelector('.an-sigil-page').scrollTop = 0 })
    const area = await page.locator('.an-sigil-page').boundingBox()
    await page.mouse.move(area.x + 12, area.y + area.height / 2)
    await page.mouse.wheel(0, 10000); await page.waitForTimeout(100)
    const wheel = await rects(page)
    assert.ok(wheel.scrollTop > 0, 'Wheel did not scroll the analysis page')
    const last = page.locator('.an-delta-change').last()
    await last.scrollIntoViewIfNeeded(); await last.click()
    await page.waitForFunction(() => document.querySelector('.an-delta-change:last-child[aria-pressed="true"]'))
    assert.ok(await page.evaluate(() => !!window.analysisScrollFixture.studio.getState().changeFocus))
    const lastVisible = await rects(page)
    assert.ok(lastVisible.lastChangeBottom <= lastVisible.page.bottom + 1)
    assert.ok(Math.abs(lastVisible.tabs.top - expanded.tabs.top) < 1, 'Tabs moved with content')
    if (['short-zh', 'mobile-en', 'mobile-landscape'].includes(spec.name)) await page.screenshot({ path: resolve(out, `${spec.name}-changes.png`) })
    // Open geometric/core details below the large comparison, then reach the final row.
    await page.locator('.an-geometry > summary').click()
    const cores = page.locator('.an-geometry > .an-bonus-section').first()
    await cores.locator(':scope > summary').click()
    const lastCore = cores.locator('.an-core').last()
    await lastCore.locator(':scope > summary').click()
    const note = lastCore.locator('.an-bonus-note')
    // On a short screen a paragraph can exceed the entire viewport. Its start
    // and end must each be reachable, rather than visible at the same instant.
    await note.evaluate(node => node.scrollIntoView({ block: 'start' }))
    await settled(page)
    const noteEdge = () => note.evaluate(node => {
      const r = node.getBoundingClientRect(), p = node.closest('.an-sigil-page').getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, pageTop: p.top, pageBottom: p.bottom }
    })
    const start = await noteEdge()
    assert.ok(start.top >= start.pageTop - 1 && start.top < start.pageBottom, JSON.stringify({ case: spec.name, start }))
    await note.evaluate(node => node.scrollIntoView({ block: 'end' }))
    await settled(page)
    const end = await noteEdge(), coreVisible = { start, end }
    assert.ok(end.bottom <= end.pageBottom + 1 && end.bottom > end.pageTop, JSON.stringify({ case: spec.name, end }))
    const lines = page.locator('.an-lines .an-group').last()
    await lines.scrollIntoViewIfNeeded()
    const bottom = await rects(page)
    if (spec.name === 'short-zh') await page.screenshot({ path: resolve(out, 'short-zh-bottom.png') })
    // The independent global tab must still scroll and switch back normally.
    await page.locator('#studio-global-tab').click()
    await page.locator('#studio-global-panel').waitFor({ state: 'visible' })
    assert.equal(await page.locator('#studio-global-panel').evaluate(node => getComputedStyle(node).overflowY), 'auto')
    await page.locator('#studio-sigil-tab').click()
    assert.equal(await page.locator('.an-delta-details').evaluate(node => node.open), false)
    await page.evaluate(() => { document.querySelector('.an-sigil-page').scrollTop = 0 })
    await settled(page)
    const collapsed = await rects(page)
    assert.ok(collapsed.page.bottom <= collapsed.panel.bottom + 1)
    checks.push({ case: spec, expanded, wheel, lastVisible, coreVisible, bottom, collapsed })
    await context.close()
    activePage = undefined
    console.log(JSON.stringify({ passed: spec.name }))
  }
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, before ? 'before.json' : only ? `verification-${only}.json` : 'verification.json'), JSON.stringify({ checks, errors,
    scope: 'Real App, persisted settings, ordinary geometry and economic Workers. Pointer, wheel, expanded comparisons, nested core details and tab switching; Edge headless.' }, null, 2) + '\n')
  console.log(JSON.stringify({ mode: before ? 'before' : 'after', cases: checks.length, errors }))
} catch (error) {
  if (activePage) {
    await activePage.screenshot({ path: resolve(out, 'failure.png') })
    const geometry = await activePage.evaluate(() => {
      const selectors = ['.app-root', '.app-main', '.studio-body', '.m-sheet', '.m-sheet-body', '.m-sheet-page', '.studio-analysis', '.an-sigil-page', '.m-nav']
      return Object.fromEntries(selectors.map(selector => {
        const el = document.querySelector(selector), r = el?.getBoundingClientRect(), css = el && getComputedStyle(el)
        return [selector, r && { top: r.top, bottom: r.bottom, height: r.height, overflow: css.overflowY, flex: css.flex, scrollTop: el.scrollTop, className: el.className }]
      }))
    })
    console.error(JSON.stringify({ failed: activeSpec, geometry }))
  }
  throw error
} finally { await browser.close() }
