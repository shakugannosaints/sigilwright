// In-memory fixture only: node tools/audits/wiki-reference.mjs <Vite URL> <output directory>
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:4182'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/wiki-reference')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } })
await silenceBrowserContext(context)
const page = await context.newPage()
const reports = [], errors = []
page.on('pageerror', e => errors.push(e.message))
const check = (label, ok, detail) => { reports.push({ label, ok, detail }); if (!ok) throw new Error(`${label}: ${JSON.stringify(detail)}`) }
const settle = () => page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
async function select(id) {
  if (await page.locator('.wiki-catalog-toggle').isVisible() && !await page.locator(`[data-wiki-entry="${id}"]`).isVisible()) await page.locator('.wiki-catalog-toggle').click()
  await page.locator(`[data-wiki-entry="${id}"]`).click()
  await settle()
}
async function locale(value) {
  await page.locator('.language-toggle').click()
  await page.locator(`.language-option[lang="${value}"]`).click()
  await settle()
}
async function font(value) {
  await page.locator('.tb-right button').last().click()
  await page.locator('.set-font-size').selectOption(String(value))
  await page.keyboard.press('Escape')
  await settle()
  const actual = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
  check(`font preference ${value} is applied by App`, Math.abs(actual - 16 * value) < .1, actual)
}
async function geometry(label) {
  const measure = await page.evaluate(() => {
    const reader = document.querySelector('.wiki-reader'), library = document.querySelector('.wiki-library')
    const rect = library.getBoundingClientRect()
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, left: rect.left, right: rect.right,
      readerHeight: reader.clientHeight, readerWidth: reader.clientWidth, readerScrollWidth: reader.scrollWidth }
  })
  check(label, measure.document <= measure.viewport + 1 && measure.left >= -1 && measure.right <= measure.viewport + 1 && measure.readerHeight >= 140 && measure.readerScrollWidth <= measure.readerWidth + 1, measure)
}
try {
  await page.goto(`${base}/tests/fixtures/font-size.html`)
  await page.locator('[data-guide="nav-library"]').click()
  await settle()
  check('Great Library is a top-level view', await page.locator('.app-root.view-library').count() === 1 && await page.locator('.cx-tabs').count() === 0)
  const ids = await page.locator('[data-wiki-entry]').evaluateAll(items => items.map(e => e.dataset.wikiEntry))
  const catalog = await page.evaluate(async () => {
    const { WIKI_ENTRIES, WIKI_GROUPS } = await import('/src/ui/codex/wikiCatalog.ts')
    return { ids: WIKI_ENTRIES.map(entry => entry.id), groups: WIKI_GROUPS.length }
  })
  check('catalog exposes all registered articles and shelves', ids.length === catalog.ids.length && catalog.ids.every(id => ids.includes(id)) && await page.locator('.wiki-nav-group').count() === catalog.groups, ids)
  for (const id of ids) {
    await select(id)
    check(`article ${id}`, await page.locator(`#calculation-${id}`).count() === 1 && !/wiki\.[\w.-]+|\{(?:iterations|commands|shapes|free|retain|feedReference)\}/.test(await page.locator('.wiki-article').innerText()))
  }
  await select('generator')
  const quality = page.locator('.wiki-article .glossary-term[aria-label*="几何品质"]').first()
  await quality.hover()
  await page.locator('.tip .tip-summary').last().waitFor()
  check('term hover shows summary without a formula', (await page.locator('.tip .tip-summary').last().innerText()).length <= 180 && await page.locator('.tip .wiki-calculation, .tip .calculation-text').count() === 0)
  await page.screenshot({ path: resolve(output, 'summary-hover-zh.png') })
  await quality.click()
  await page.waitForFunction(() => document.activeElement?.id === 'wiki-term-quality')
  check('noun click locates its exact full definition', await page.locator('#calculation-term-index #wiki-term-quality').count() === 1 && await page.locator('.tip').count() === 0)
  await select('generator')
  await quality.focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.id === 'wiki-term-quality')
  check('keyboard activation also opens the term reference', await page.locator('#calculation-term-index').count() === 1)
  await page.keyboard.press('Control+f')
  await page.locator('.page-search input').fill('吞吐')
  await page.locator('.page-search-result').filter({ hasText: '名词释义索引' }).filter({ hasText: '吞吐' }).first().click()
  await page.waitForFunction(() => document.activeElement?.id === 'wiki-term-throughput')
  check('full-text search locates individual definitions', await page.locator('#calculation-term-index').count() === 1)
  await page.locator('[data-guide="nav-stars"]').click()
  const help = page.locator('.help[aria-label="重铸 · ?"]').first()
  await help.hover()
  await page.locator('.tip .tip-summary').last().waitFor()
  const shortHelp = await page.locator('.tip .tip-summary').last().innerText()
  await help.click()
  await page.locator('#calculation-context').waitFor()
  check('question mark opens the complete explanation in the library', (await page.locator('.wiki-context').innerText()).length > shortHelp.length && await page.locator('.tip').count() === 0)
  check('context links to the corresponding calculation article', (await page.locator('.wiki-related').innerText()).includes('重铸与星尘'))
  await page.screenshot({ path: resolve(output, 'context-zh.png') })
  await page.locator('.tb-right button').last().click()
  await page.locator('.modal .help').first().click()
  await page.locator('#calculation-context').waitFor()
  check('settings question closes the modal and reveals the reference', await page.locator('.modal').count() === 0)
  await select('term-index')
  await page.screenshot({ path: resolve(output, 'definitions-zh.png') })
  await select('orientation')
  await page.screenshot({ path: resolve(output, 'desktop-zh.png') })
  const input = page.locator('.wiki-search input')
  await input.fill('原墨')
  await settle()
  check('local search finds raw ink', await page.locator('.wiki-search-results .wiki-nav-entry').count() >= 1)
  await input.fill('512')
  await settle()
  check('local search indexes body text', await page.locator('.wiki-search-results .wiki-nav-entry').count() >= 1)
  await input.fill('sqrt')
  await settle()
  check('local search indexes code examples', await page.locator('.wiki-search-results .wiki-nav-entry').count() > 0)
  await input.fill('x-no-match-721')
  await settle()
  check('empty search state', await page.locator('.wiki-empty').isVisible())
  await input.fill('')
  await page.keyboard.press('Control+f')
  await page.locator('.page-search input').fill('for')
  await page.locator('.page-search-result').filter({ hasText: 'for：有限次数绘图循环' }).click()
  check('Ctrl+F opens an unmounted article', await page.locator('#calculation-console-loop').count() === 1)
  await page.locator('.wiki-toc a').last().click()
  check('article contents scrolls reader', await page.locator('.wiki-reader').evaluate(e => e.scrollTop) > 0)
  await select('console-loop')
  await page.locator('#calculation-console-loop .wiki-example-reveal>summary').first().click()
  check('tutorial code has real newlines', (await page.locator('.wiki-code code').first().innerText()).includes('\n'))
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.locator('.wiki-code button').first().click()
  await page.locator('.wiki-copy-status').first().waitFor()
  const copied = await page.evaluate(() => navigator.clipboard.readText()), example = await page.locator('.wiki-code code').first().textContent()
  check('copy preserves the complete code', copied.replaceAll('\r\n', '\n') === example, { copied, example })
  await page.screenshot({ path: resolve(output, 'console-zh.png') })
  await locale('en-US')
  check('language switch retains article and translates it', await page.locator('#calculation-console-loop').count() === 1 && /counted drawing loops/i.test(await page.locator('.wiki-article-head h1').innerText()))
  for (const id of ids) {
    await select(id)
    check(`English article ${id}`, !/wiki\.[\w.-]+/.test(await page.locator('.wiki-article').innerText()))
  }
  await select('console-reference')
  check('command registry includes aliases and syntax', /circle/.test(await page.locator('.wiki-commands').innerText()) && /rm/.test(await page.locator('.wiki-commands').innerText()))
  await page.screenshot({ path: resolve(output, 'desktop-en.png') })
  for (const language of ['en-US', 'zh-CN']) {
    await locale(language)
    for (const scale of [1, 1.5]) {
      await font(scale)
      for (const width of [1440, 1024, 760, 390, 320]) {
        await page.setViewportSize({ width, height: 960 })
        await settle()
        for (const id of ['orientation', 'terms', 'console-loop', 'console-reference', 'sub-transfer']) {
          await select(id)
          await geometry(`${language} ${scale} ${width} ${id}`)
        }
        if (width === 390 && scale === 1.5) {
          await select('console-loop')
          await page.screenshot({ path: resolve(output, `mobile-${language}.png`) })
          check(`${language} mobile catalog collapses after selection`, !await page.locator('.wiki-catalog').isVisible())
          await input.fill('sqrt')
          check(`${language} mobile search opens results`, await page.locator('.wiki-catalog').isVisible() && await page.locator('.wiki-catalog-toggle').getAttribute('aria-expanded') === 'true')
          await page.locator('.wiki-search-results .wiki-nav-entry').first().click()
          check(`${language} mobile result returns to reading`, !await page.locator('.wiki-catalog').isVisible() && await input.inputValue() === '')
          await input.fill('sqrt')
          await settle()
          await page.locator('.wiki-catalog-toggle').click()
          check(`${language} mobile toggle closes search results`, !await page.locator('.wiki-catalog').isVisible() && await input.inputValue() === '')
        }
      }
      await page.setViewportSize({ width: 1440, height: 960 })
    }
  }
  const touch = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  touch.on('pageerror', e => errors.push(e.message))
  try {
    await touch.goto(`${base}/tests/fixtures/font-size.html`)
    await touch.locator('[data-guide="nav-library"]').tap()
    await touch.locator('.wiki-catalog-toggle').tap()
    await touch.locator('[data-wiki-entry="generator"]').tap()
    await touch.locator('.wiki-article .glossary-term[aria-label*="几何品质"]').first().tap()
    await touch.waitForFunction(() => document.activeElement?.id === 'wiki-term-quality')
    check('touch activation locates the definition and closes the catalog', !await touch.locator('.wiki-catalog').isVisible())
    await touch.screenshot({ path: resolve(output, 'touch-definition-zh.png') })
    await touch.locator('[data-guide="nav-stars"]').tap()
    await touch.locator('.help[aria-label="重铸 · ?"]').first().tap()
    await touch.locator('#calculation-context').waitFor()
    check('touch question opens full help in the library', await touch.locator('.tip').count() === 0)
  } finally { await touch.close() }
  check('no browser exceptions', errors.length === 0, errors)
  console.log(JSON.stringify({ checks: reports.length, passed: reports.filter(r => r.ok).length, output }))
} catch (error) {
  await page.screenshot({ path: resolve(output, 'failure.png') })
  console.error(error)
  process.exitCode = 1
} finally {
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ reports, errors }, null, 2))
  await browser.close()
}
