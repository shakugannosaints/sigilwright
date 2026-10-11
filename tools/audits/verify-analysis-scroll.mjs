import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const before = process.argv.includes('--before')
const out = resolve(process.env.SW_QA_OUT ?? 'docs/reviews/2026-10-10/analysis-scroll')
const scratch = 'F:/temp/codex/analysis-scroll-browser'
await mkdir(out, { recursive: true }); await mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true, executablePath: process.env.SW_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const errors = [], checks = []
const only = process.argv.find(arg => arg.startsWith('--case='))?.slice(7)
const processing = process.argv.includes('--processing')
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
  { name: 'very-short-desktop', width: 1024, height: 320, locale: 'en-US', fontScale: 1.5, uiScale: 1.25 },
  { name: 'narrow-desktop', width: 720, height: 480, locale: 'zh-CN', fontScale: 1.5, uiScale: 1.25, layout: 'desktop' },
  { name: 'small-phone', width: 320, height: 568, locale: 'en-US', fontScale: 1.5, touch: true },
  { name: 'touch-landscape', width: 1024, height: 600, locale: 'zh-CN', fontScale: 1.5, touch: true, layout: 'mobile' },
  { name: 'resize-desktop', width: 1024, height: 360, locale: 'en-US', fontScale: 1.5, uiScale: 1.25, resize: true },
]
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
const rects = page => page.evaluate(() => {
  const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height } }
  const page = document.querySelector('.an-sigil-page'), lines = document.querySelector('.an-lines'), changes = document.querySelectorAll('.an-delta-change')
  const wholePanel = getComputedStyle(page).overflowY === 'visible'
  const scroll = wholePanel ? page.closest('.studio-analysis') : page
  const last = changes[changes.length - 1].getBoundingClientRect()
  return { panel: rect('.studio-analysis'), tabs: rect('.an-tabs'), page: rect('.an-sigil-page'),
    pageOverflow: getComputedStyle(page).overflowY, wholePanel, scrollTop: scroll.scrollTop, clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight,
    viewport: rect(wholePanel ? '.studio-analysis' : '.an-sigil-page'),
    linesHeight: lines.clientHeight, linesOverflow: getComputedStyle(lines).overflowY, changes: changes.length, lastChangeBottom: last.bottom }
})
try {
  for (const spec of cases) {
    if (only && spec.name !== only) continue
    if (processing && !['desktop-zh', 'very-short-desktop', 'small-phone'].includes(spec.name)) continue
    const context = await browser.newContext({ viewport: spec.resize ? { width: 1280, height: 900 } : { width: spec.width, height: spec.height }, hasTouch: !!spec.touch })
    const page = await context.newPage()
    activePage = page; activeSpec = spec
    page.on('pageerror', e => errors.push(`${spec.name}: ${e}`))
    page.on('console', m => { if (m.type() === 'error') errors.push(`${spec.name}: ${m.text()}`) })
    await page.goto(`${process.env.SW_QA_URL ?? 'http://127.0.0.1:3012'}/tests/fixtures/analysis-scroll.html`)
    await page.waitForFunction(() => window.analysisScrollFixture?.studio.getState().solveReady)
    await page.evaluate(spec => window.analysisScrollFixture.ui.getState().setSettings({
      locale: spec.locale, fontScale: spec.fontScale, uiScale: spec.uiScale ?? 1, layout: spec.layout ?? 'auto',
    }), spec)
    if (spec.resize) await page.setViewportSize({ width: spec.width, height: spec.height })
    if (await page.locator('[data-sheet="studio"]').count()) await page.locator('[data-sheet="studio"] .m-sheet-tab').click()
    if (processing) {
      await page.evaluate(() => {
        const { game, studio } = window.analysisScrollFixture
        game.state.research.push('r.ink.processing'); game.invalidate()
        studio.setState({ processingRecipe: 'fire' })
      })
      await page.locator('.processing-body').waitFor({ state: 'visible' })
      await settled(page)
      const body = page.locator('.processing-body')
      const owner = await body.evaluate(node => getComputedStyle(node).overflowY === 'visible') ? page.locator('.processing-panel') : body
      const box = await owner.boundingBox()
      assert.ok(box.height >= 16)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await page.mouse.wheel(0, 1000000); await page.waitForTimeout(100)
      const result = await body.evaluate(node => {
        const scroll = getComputedStyle(node).overflowY === 'visible' ? node.parentElement : node
        return { clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight, scrollTop: scroll.scrollTop,
          bottom: scroll.getBoundingClientRect().bottom, lastBottom: node.lastElementChild.getBoundingClientRect().bottom }
      })
      assert.ok(result.lastBottom <= result.bottom + 1, JSON.stringify({ case: spec.name, result }))
      if (result.scrollHeight > result.clientHeight) assert.ok(result.scrollTop > 0)
      checks.push({ case: spec, processing: result })
      await context.close(); activePage = undefined
      console.log(JSON.stringify({ passed: `processing-${spec.name}` }))
      continue
    }
    await page.evaluate(() => window.analysisScrollFixture.edit())
    await page.waitForFunction(() => document.querySelector('.studio-analysis')?.getAttribute('aria-busy') === 'false' && document.querySelector('.an-delta-details'))
    await settled(page)
    // On tiny viewports a control can be taller than the visible panel. Click
    // its visible intersection, rather than its offscreen geometric centre.
    const click = async locator => {
      await locator.evaluate(node => node.scrollIntoView({ block: 'start' }))
      await settled(page)
      const point = await locator.evaluate(node => {
        const r = node.getBoundingClientRect(), p = node.closest('.studio-analysis').getBoundingClientRect()
        return { x: (Math.max(r.left, p.left) + Math.min(r.right, p.right)) / 2, y: (Math.max(r.top, p.top) + Math.min(r.bottom, p.bottom)) / 2 }
      })
      await page.mouse.click(point.x, point.y)
    }
    await click(page.locator('.an-delta-elements > summary'))
    await click(page.locator('.an-delta-details > summary'))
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
    assert.equal(expanded.pageOverflow, expanded.wholePanel ? 'visible' : 'auto')
    assert.ok(expanded.clientHeight >= 16)
    assert.ok(expanded.viewport.top >= 0 && expanded.viewport.bottom <= spec.height + 1, 'Panel outside screen')
    assert.ok(expanded.scrollHeight > expanded.clientHeight)
    assert.equal(expanded.linesOverflow, 'visible')
    const scrollArea = page.locator(expanded.wholePanel ? '.studio-analysis' : '.an-sigil-page')
    await scrollArea.evaluate(node => { node.scrollTop = 0 })
    const area = await scrollArea.boundingBox()
    await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
    await page.mouse.wheel(0, 10000); await page.waitForTimeout(100)
    const wheel = await rects(page)
    assert.ok(wheel.scrollTop > 0, 'Wheel did not scroll the analysis page')
    const last = page.locator('.an-delta-change').last()
    await click(last)
    await page.waitForFunction(() => document.querySelector('.an-delta-change:last-child[aria-pressed="true"]'))
    assert.ok(await page.evaluate(() => !!window.analysisScrollFixture.studio.getState().changeFocus))
    await last.evaluate(node => node.scrollIntoView({ block: 'end' }))
    await settled(page)
    const lastVisible = await rects(page)
    assert.ok(lastVisible.lastChangeBottom <= lastVisible.viewport.bottom + 1)
    if (!expanded.wholePanel) assert.ok(Math.abs(lastVisible.tabs.top - expanded.tabs.top) < 1, 'Tabs moved with content')
    if (['short-zh', 'mobile-en', 'mobile-landscape', 'very-short-desktop', 'resize-desktop'].includes(spec.name)) await page.screenshot({ path: resolve(out, `${spec.name}-changes.png`) })
    // Open geometric/core details below the large comparison, then reach the final row.
    await click(page.locator('.an-geometry > summary'))
    const cores = page.locator('.an-geometry > .an-bonus-section').first()
    await click(cores.locator(':scope > summary'))
    const lastCore = cores.locator('.an-core').last()
    await click(lastCore.locator(':scope > summary'))
    const note = lastCore.locator('.an-bonus-note')
    // On a short screen a paragraph can exceed the entire viewport. Its start
    // and end must each be reachable, rather than visible at the same instant.
    await note.evaluate(node => node.scrollIntoView({ block: 'start' }))
    await settled(page)
    const noteEdge = () => note.evaluate(node => {
      const r = node.getBoundingClientRect(), page = node.closest('.an-sigil-page')
      const p = (getComputedStyle(page).overflowY === 'visible' ? page.closest('.studio-analysis') : page).getBoundingClientRect()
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
    await click(page.locator('#studio-global-tab'))
    await page.locator('#studio-global-panel').waitFor({ state: 'visible' })
    assert.equal(await page.locator('#studio-global-panel').evaluate(node => getComputedStyle(node).overflowY), expanded.wholePanel ? 'visible' : 'auto')
    const global = page.locator('#studio-global-panel')
    await global.locator('details > summary').evaluateAll(nodes => nodes.forEach(node => {
      if (!node.parentElement.open) node.click()
    }))
    await settled(page)
    const globalBox = await page.locator(expanded.wholePanel ? '.studio-analysis' : '#studio-global-panel').boundingBox()
    await page.mouse.move(globalBox.x + globalBox.width / 2, globalBox.y + globalBox.height / 2)
    await page.mouse.wheel(0, 1000000); await page.waitForTimeout(100)
    const globalBottom = await global.evaluate(node => {
      const scroll = getComputedStyle(node).overflowY === 'visible' ? node.closest('.studio-analysis') : node
      const box = scroll.getBoundingClientRect(), last = node.lastElementChild.getBoundingClientRect()
      return { bottom: box.bottom, lastBottom: last.bottom, scrollTop: scroll.scrollTop, clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight }
    })
    assert.ok(globalBottom.lastBottom <= globalBottom.bottom + 1, JSON.stringify({ case: spec.name, globalBottom }))
    if (globalBottom.scrollHeight > globalBottom.clientHeight) assert.ok(globalBottom.scrollTop > 0, 'Global bonuses did not scroll')
    await click(page.locator('#studio-sigil-tab'))
    assert.equal(await page.locator('.an-delta-details').evaluate(node => node.open), false)
    await scrollArea.evaluate(node => { node.scrollTop = 0 })
    await settled(page)
    const collapsed = await rects(page)
    assert.ok(collapsed.viewport.bottom <= collapsed.panel.bottom + 1)
    checks.push({ case: spec, expanded, wheel, lastVisible, coreVisible, bottom, globalBottom, collapsed })
    await context.close()
    activePage = undefined
    console.log(JSON.stringify({ passed: spec.name }))
  }
  assert.deepEqual(errors, [])
  await writeFile(resolve(out, processing ? 'processing-verification.json' : before ? 'before.json' : only ? `verification-${only}.json` : 'verification.json'), JSON.stringify({ checks, errors,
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
