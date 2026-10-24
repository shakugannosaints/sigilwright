import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5195'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-toolbar-fix-20261025')
const engine = process.env.TOOLBAR_ENGINE ?? 'chromium'
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const raw = gunzipSync(await readFile(new URL('../../docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz', import.meta.url))).toString('utf8')
const browser = engine === 'webkit' ? await webkit.launch({ headless: true })
  : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const checks = [], layouts = [], errors = []
const check = (name, value) => { assert.ok(value, name); checks.push(name) }
let page, completion
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  await silenceBrowserContext(context)
  page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: '开始', exact: true }).tap()
  await page.locator('.studio-stage').waitFor()
  completion = await page.evaluate(async raw => {
    const runtime = await import('/src/ui/runtime.ts'); runtime.stopLoop()
    const { Game } = await import('/src/core/economy/game.ts')
    const { deserialize } = await import('/src/core/save/save.ts')
    const { graduationCount, endingReached } = await import('/src/content/economy/chapter6.ts')
    const { useUI } = await import('/src/ui/store.ts')
    const { useStudio } = await import('/src/ui/studio/studioStore.ts')
    const g = new Game(deserialize(raw))
    if (!runtime.replaceGame(g)) throw new Error('Could not install isolated toolbar fixture')
    runtime.stopLoop()
    // Repeated viewport changes exercise layout; keep the performance notice out of this fixture.
    useUI.getState().setSettings({ locale: 'zh-CN', guide: false, reduceMotion: true, layout: 'auto', uiScale: 1, fontScale: 1, music: 0, sfx: 0, geometrySound: false, performanceWarnings: false })
    useUI.setState({ modal: null, toasts: [] })
    useUI.getState().openStudio('d360')
    window.toolbarQA = { runtime, useUI, useStudio }
    return { graduated: graduationCount(g.state.album), ending: endingReached(g.state.album), paint: g.isUnlocked('tool', 'paint'), symmetry: g.isUnlocked('tool', 'symbrush') }
  }, raw)
  check('Completed save includes paint and symmetry tools', completion.graduated === 7 && completion.ending && completion.paint && completion.symmetry)
  await page.waitForFunction(() => document.querySelector('.studio-stage')?.getAttribute('data-economy-pending') === 'false')
  const rail = page.locator('[data-guide=toolbar]')
  for (const [w, h] of [[320, 568], [360, 800], [390, 844], [430, 932], [844, 390], [820, 1180], [1180, 820], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h })
    for (const locale of ['zh-CN', 'en-US']) for (const fontScale of [1, 1.5]) {
      await page.evaluate(({ locale, fontScale }) => window.toolbarQA.useUI.getState().setSettings({ locale, fontScale }), { locale, fontScale })
      await page.waitForTimeout(150)
      const measurement = await rail.evaluate(el => {
        const rect = node => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
        return { rail: rect(el), mobile: document.documentElement.classList.contains('is-mobile'), short: document.documentElement.classList.contains('is-short'), overflow: document.documentElement.scrollWidth > innerWidth,
          rows: getComputedStyle(el).gridTemplateRows, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
          buttons: [...el.querySelectorAll('[data-tool]')].map(b => ({ tool: b.dataset.tool, ...rect(b) })) }
      })
      layouts.push({ w, h, locale, fontScale, ...measurement })
      const label = `${w}x${h} ${locale} ${fontScale}`
      check(`${label}: rail fits horizontally`, measurement.rail.left >= 0 && measurement.rail.right <= w && !measurement.overflow)
      check(`${label}: each tool fits inside the rail`, measurement.buttons.every(b => b.left >= measurement.rail.left && b.right <= measurement.rail.right && (measurement.short || b.top >= measurement.rail.top && b.bottom <= measurement.rail.bottom)))
      check(`${label}: touch targets retain 44px`, !measurement.mobile || measurement.buttons.every(b => b.width >= 44 && b.height >= 44))
      const prior = await page.evaluate(() => window.toolbarQA.useStudio.getState().snap)
      await rail.locator('[data-tool=snap]').tap()
      check(`${label}: rightmost snap button responds`, prior !== await page.evaluate(() => window.toolbarQA.useStudio.getState().snap))
      await rail.locator('[data-tool=snap]').tap()
      if ([320, 390, 844, 1440].includes(w) && locale === 'zh-CN' && fontScale === 1) {
        await rail.evaluate(el => { el.scrollTop = 0 })
        await page.screenshot({ path: path.join(out, `${engine}-after-${w}.png`), animations: 'disabled' })
      }
    }
  }
  // Folded groups retain every primitive and open a bounded menu on narrow phones.
  await page.setViewportSize({ width: 320, height: 568 })
  await page.evaluate(() => window.toolbarQA.useUI.getState().setSettings({ locale: 'zh-CN', fontScale: 1 }))
  await page.waitForTimeout(150)
  for (const [group, tool] of [['shape', 'circle'], ['line', 'segment'], ['curve', 'arc']]) {
    await rail.locator(`[data-tool=group-${group}]`).tap()
    const menu = rail.locator('.tool-group-pop')
    check(`${group}: flyout fits the viewport`, await menu.evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }))
    await menu.locator(`[data-tool=${tool}]`).tap()
    check(`${group}: folded tool remains selectable`, tool === await page.evaluate(() => window.toolbarQA.useStudio.getState().tool))
  }
  await rail.locator('[data-tool=paint]').tap()
  await page.locator('[data-paint-draw]').tap()
  check('Painting returns to the fitted drawing toolbar', await rail.locator('[data-tool=snap]').isVisible())
  check('No uncaught browser exceptions', errors.length === 0)
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(out, `${engine}-failure.png`) }).catch(() => {})
  throw error
} finally {
  await writeFile(path.join(out, `${engine}-toolbar-results.json`), JSON.stringify({ engine, version: browser.version(), completion, checks, layouts, errors, performanceWarnings: false, realDevices: 0 }, null, 2))
  await browser.close()
}
console.log(JSON.stringify({ engine, checks: checks.length, layouts: layouts.length, errors }))
