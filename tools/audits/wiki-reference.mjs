// In-memory fixture only: node tools/audits/wiki-reference.mjs <Vite URL> <output directory>
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const base = process.argv[2] ?? 'http://127.0.0.1:4182'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/wiki-reference')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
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
  await page.locator('.cx-tabs button').filter({ hasText: '计算方法' }).click()
  await settle()
  check('calculations remains the final Codex tab', (await page.locator('.cx-tabs button').last().innerText()).includes('计算方法'))
  const ids = await page.locator('[data-wiki-entry]').evaluateAll(items => items.map(e => e.dataset.wikiEntry))
  check('37 articles in seven shelves', ids.length === 37 && await page.locator('.wiki-nav-group').count() === 7, ids)
  for (const id of ids) {
    await select(id)
    check(`article ${id}`, await page.locator(`#calculation-${id}`).count() === 1 && !/wiki\.[\w.-]+|\{(?:iterations|commands|shapes|free|retain|feedReference)\}/.test(await page.locator('.wiki-article').innerText()))
  }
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
