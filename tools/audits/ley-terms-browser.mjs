import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const url = process.env.LEY_URL ?? 'http://127.0.0.1:5177/'
const out = path.resolve('docs/reviews/2026-10-23/ley-terminology')
const temp = 'F:/temp/codex/sigilwright-ley-terms-20261023/browser'
await fs.mkdir(out, { recursive: true }); await fs.mkdir(temp, { recursive: true })
process.env.TEMP = temp; process.env.TMP = temp
const browser = await chromium.launch({ headless: true, executablePath: process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: ['--disable-background-networking', '--disable-component-update'] })
const errors = [], checks = []
let current
const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png'), animations: 'disabled' })
const termHeading = (page, id) => page.locator(`[id="wiki-term-${id}"]`)
const definitions = page => page.evaluate(async () => {
  const { GLOSSARY } = await import('/src/ui/kit/glossary.ts')
  const { referenceTargetForTerm, explanationSummary } = await import('/src/ui/codex/wikiReference.ts')
  const { WIKI_ENTRIES } = await import('/src/ui/codex/wikiCatalog.ts')
  const { t } = await import('/src/i18n/index.ts')
  return GLOSSARY.filter(term => /^(ley\.|leyTool\.|leySpellcraft)/.test(term.id)).map(term => ({
    id: term.id, name: term.name, body: term.body, summary: explanationSummary(term.body),
    article: t(WIKI_ENTRIES.find(e => e.id === referenceTargetForTerm(term.id).id).title),
  }))
})
try {
  for (const locale of ['zh-CN', 'en-US']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
    await context.addInitScript(locale => localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ locale, guide: false, reduceMotion: true, music: 0, sfx: 0 })), locale)
    const page = await context.newPage(); current = page; page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(`${locale}: ${error}`))
    page.on('console', message => { if (message.type() === 'error') errors.push(`${locale}: ${message.text()}`) })
    await page.goto(url)
    await page.locator('.entry-news').click()
    await page.locator('#release-title').waitFor()
    const terms = await definitions(page), strength = terms.find(t => t.id === 'ley.strength')
    assert.equal(terms.length, 20)
    const trigger = page.locator('.release-notes .glossary-term').filter({ hasText: new RegExp('^' + strength.name + '$', 'i') }).first()
    await trigger.hover()
    const tooltip = page.getByRole('tooltip').last()
    await tooltip.waitFor()
    assert.equal(await tooltip.locator('.tip-summary').textContent(), strength.summary)
    await shot(page, `hover-${locale}`)
    await tooltip.locator('.tip-reference-link').click()
    await termHeading(page, strength.id).waitFor()
    assert((await termHeading(page, strength.id).locator('..').textContent()).includes(strength.body))
    await termHeading(page, strength.id).locator('..').locator('button').last().click()
    await page.locator('#wiki-ley-settlement').waitFor()
    assert((await page.locator('#calculation-ley').textContent()).includes('W = 3'))
    await shot(page, `settlement-${locale}`)
    for (const term of terms) {
      await page.locator('.wiki-search input').fill(term.name)
      await page.locator('.wiki-search-results .wiki-nav-entry').filter({ hasText: term.article }).first().waitFor()
    }
    await page.locator('.wiki-search input').fill('')
    await page.evaluate(async () => {
      window.leyReview = await import('/tests/fixtures/ley-ui-review.ts')
      window.leyReview.setupLeyReview(true)
    })
    await page.locator('[data-guide="nav-ley"]').click()
    await page.locator('.ley-node-result').first().locator('summary').click()
    const multiplier = terms.find(t => t.id === 'ley.multiplier')
    await page.locator('.ley-node-detail .glossary-term').filter({ hasText: new RegExp('^' + multiplier.name + '$', 'i') }).first().hover()
    await page.getByRole('tooltip').last().waitFor()
    assert.equal(await page.getByRole('tooltip').last().locator('.tip-summary').textContent(), multiplier.summary)
    await page.mouse.move(5, 5)
    const relationSummary = page.locator('.ley-panel details').filter({ has: page.locator('.ley-relation') }).locator('summary').first()
    await relationSummary.click()
    const radial = terms.find(t => t.id === 'leySpellcraft.radial')
    await page.locator('.ley-relation').filter({ hasText: radial.name }).first().hover()
    await page.getByRole('tooltip').last().waitFor()
    assert.equal(await page.getByRole('tooltip').last().locator('.tip-summary').textContent(), radial.summary)
    await shot(page, `radial-${locale}`)
    await page.getByRole('tooltip').last().locator('.tip-reference-link').click()
    await termHeading(page, radial.id).waitFor()
    assert((await termHeading(page, radial.id).locator('..').textContent()).includes(radial.body))
    if (locale === 'en-US') assert(!/\p{Script=Han}/u.test(await page.locator('.wiki-article').textContent()))
    checks.push({ locale, device: 'desktop', terms: 20, announcementHover: true, formalTermLink: true, mechanismLink: true, search: true, multiplierHover: true, radialHoverAndLink: true })
    await context.close()
  }
  for (const locale of ['zh-CN', 'en-US']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
    await context.addInitScript(locale => localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ locale, guide: false, reduceMotion: true, music: 0, sfx: 0 })), locale)
    const page = await context.newPage(); current = page; page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(`${locale}-mobile: ${error}`))
    page.on('console', message => { if (message.type() === 'error') errors.push(`${locale}-mobile: ${message.text()}`) })
    await page.goto(url); await page.locator('.entry-news').tap(); await page.locator('#release-title').waitFor()
    const strength = (await definitions(page)).find(t => t.id === 'ley.strength')
    await page.locator('.release-notes .glossary-term').filter({ hasText: new RegExp('^' + strength.name + '$', 'i') }).first().tap()
    await termHeading(page, strength.id).waitFor()
    await page.waitForFunction(id => document.activeElement?.id === `wiki-term-${id}`, strength.id)
    await shot(page, `mobile-term-${locale}`)
    const widths = await page.locator('.wiki-reader').evaluate(el => ({ scroll: el.scrollWidth, client: el.clientWidth }))
    assert(widths.scroll <= widths.client + 1, JSON.stringify(widths))
    await termHeading(page, strength.id).locator('..').locator('button').last().tap()
    await page.waitForFunction(() => document.activeElement?.id === 'wiki-ley-settlement')
    await shot(page, `mobile-settlement-${locale}`)
    checks.push({ locale, device: 'touch-emulation', termTap: true, focusedDefinition: true, mechanismTap: true, horizontalOverflow: false })
    await context.close()
  }
  assert.deepEqual(errors, [])
  await fs.writeFile(path.join(out, 'browser.json'), JSON.stringify({ browser: await browser.version(), checks, errors }, null, 2) + '\n')
  console.log(JSON.stringify({ checks, errors }, null, 2))
} catch (error) {
  if (current && !current.isClosed()) await shot(current, 'failure')
  throw error
} finally { await browser.close() }
