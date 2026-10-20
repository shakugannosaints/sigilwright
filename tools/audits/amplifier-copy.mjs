// Isolated browser context and an in-memory fixture; never opens a player profile.
// node tools/audits/amplifier-copy.mjs <Vite URL> <output directory>
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:4187'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/amplifier-copy-20261021')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' })
const page = await context.newPage(), checks = [], errors = []
page.on('pageerror', error => errors.push(error.message))
page.setDefaultTimeout(15_000)
const check = (name, result) => { assert.ok(result, name); checks.push(name) }
const settle = () => page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) })
async function select(id) {
  const link = page.locator(`[data-wiki-entry="${id}"]`)
  if (!await link.isVisible()) await page.locator('.wiki-catalog-toggle').click()
  await link.click(); await page.locator(`#calculation-${id}`).waitFor(); await settle()
}
async function language(locale) {
  await page.locator('.language-toggle').click()
  await page.locator(`.language-option[lang="${locale}"]`).click(); await settle()
}
try {
  await page.goto(base)
  const notice = page.getByRole('note', { name: '测试版本', exact: true })
  await notice.waitFor()
  check('Chinese notice matches the requested copy', (await notice.locator('p').innerText()) === '游戏尚处于测试版本，如果有问题请反馈。')
  await notice.scrollIntoViewIfNeeded(); await settle()
  await page.waitForFunction(() => {
    for (let el = document.querySelector('.release-notice'); el; el = el.parentElement) if (Number(getComputedStyle(el).opacity) < 1) return false
    return true
  })
  await page.screenshot({ path: resolve(output, 'notice-zh.png') })
  await language('en-US')
  check('English notice uses the current release', await page.getByRole('note', { name: 'Test Version', exact: true }).isVisible())
  await language('zh-CN')

  await page.goto(`${base}/tests/fixtures/font-size.html`)
  await page.locator('[data-guide="nav-library"]').waitFor()
  const counts = await page.evaluate(async () => {
    const runtime = await import('/src/ui/runtime.ts')
    const { R } = await import('/src/core/registry/index.ts')
    const { mechanismReferences } = await import('/src/ui/codex/mechanismReference.ts')
    const { GLOSSARY } = await import('/src/ui/kit/glossary.ts')
    const { WIKI_ENTRIES } = await import('/src/ui/codex/wikiCatalog.ts')
    // Runtime may install the prepared fixture while the imports are loading.
    const game = runtime.game
    game.state.ward = 6
    Object.assign(game.state.flags, { ending: 1, altar: 1 })
    Object.assign(game.state.life, { reforges: 1, ascensions: 1, unities: 2 })
    game.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
    game.state.stars = R.stars.all().map(s => s.id)
    for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
    game.state.upgrades = Object.fromEntries(R.upgrades.all().map(u => [u.id, 1]))
    game.state.named = Object.fromEntries(R.named.all().map(n => [n.id, 1]))
    for (const named of R.leyNamed.all()) game.state.flags['ley.' + named.id] = 1
    game.invalidate()
    return { articles: WIKI_ENTRIES.length, glossary: GLOSSARY.length, ...Object.fromEntries(['rules', 'research', 'upgrades', 'stars', 'familiars', 'nodes', 'named', 'ley'].map(source => [source, mechanismReferences(source).length])) }
  })
  await page.locator('[data-guide="nav-library"]').click(); await settle()
  writeFileSync(resolve(output, 'library-snapshot.txt'), await page.locator('.wiki-library').ariaSnapshot())
  const ids = await page.locator('[data-wiki-entry]').evaluateAll(items => items.map(e => e.dataset.wikiEntry))
  check('all articles appear in the catalog', ids.length === counts.articles)
  for (const locale of ['zh-CN', 'en-US']) {
    if (locale === 'en-US') await language(locale)
    for (const id of ids) {
      await select(id)
      check(`${locale}: article ${id} renders resolved prose`, !/\bwiki\.[\w.-]+|\{[\w-]+\}/.test(await page.locator('.wiki-article').innerText()))
    }
    for (const [id, count] of [['upgrade-reference', counts.upgrades], ['star-reference', counts.stars]]) {
      await select(id)
      check(`${locale}: ${id} includes every visible item`, await page.locator('.wiki-definition').count() === count)
    }
    await select('amplifier')
    for (const example of ['amp-wheel', 'amp-petals', 'amp-align', 'amp-outlets', 'amplifier']) check(`${locale}: ${example} diagram renders`, await page.locator(`[data-wiki-diagram="${example}"] svg`).count() > 0)
    const label = locale === 'zh-CN' ? '结构权重' : 'Structural weight'
    const term = page.locator('#wiki-amplifier-parameters').locator('..').locator('.glossary-term').filter({ hasText: label }).first()
    await term.click()
    await page.waitForFunction(() => document.activeElement?.id === 'wiki-term-ampWeight')
    check(`${locale}: parameter text opens the exact glossary entry`, await page.locator('#wiki-term-ampWeight').isVisible())
    const mechanism = page.locator('#wiki-term-ampWeight').locator('..').getByRole('button').last()
    await mechanism.focus(); await page.keyboard.press('Enter'); await page.mouse.move(0, 0)
    await page.waitForFunction(() => document.activeElement?.id === 'wiki-amplifier-parameters')
    check(`${locale}: glossary links back to the parameter section`, true)
    await page.screenshot({ path: resolve(output, `amplifier-${locale}.png`) })
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      for (const id of ['amplifier', 'upgrade-reference', 'star-reference']) {
        await select(id)
        const size = await page.locator('.wiki-reader').evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth, document: document.documentElement.scrollWidth, viewport: innerWidth }))
        check(`${locale}: ${id} fits ${width}px`, size.scroll <= size.width + 1 && size.document <= size.viewport + 1)
        if (width === 390 && id === 'amplifier') await page.screenshot({ path: resolve(output, `amplifier-mobile-${locale}.png`) })
      }
    }
    await page.setViewportSize({ width: 1440, height: 960 })
  }
  check('no browser runtime errors', errors.length === 0)
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ counts, checks, errors }, null, 2))
  console.log(JSON.stringify({ counts, passed: checks.length, errors, output }))
} catch (error) {
  writeFileSync(resolve(output, 'failure-snapshot.txt'), await page.locator('body').ariaSnapshot())
  const active = await page.evaluate(() => ({ id: document.activeElement?.id, html: document.activeElement?.outerHTML, readerScroll: document.querySelector('.wiki-reader')?.scrollTop }))
  writeFileSync(resolve(output, 'failure.json'), JSON.stringify({ checks, errors, active, error: String(error) }, null, 2))
  throw error
} finally {
  await browser.close()
}
