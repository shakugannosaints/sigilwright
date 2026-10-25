import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5195'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-interface-help-20261025')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const engine = process.env.HELP_ENGINE ?? 'chromium'
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const raw = gunzipSync(await readFile(new URL('../../docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz', import.meta.url))).toString()
const checks = [], errors = [], cases = []
const check = (label, ok) => { assert.ok(ok, label); checks.push(label) }
let page
try {
  for (const [w, h, touch] of engine === 'webkit' ? [[390, 844, true]] : [[1440, 1000, false], [390, 844, true], [320, 568, true]]) {
    const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' })
    await silenceBrowserContext(context)
    page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(base, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '开始', exact: true }).click()
    await page.locator('.studio-stage').waitFor()
    await page.evaluate(async () => { const r = await import('/src/ui/runtime.ts'); await r.initializeSaves() })
    await page.waitForFunction(async () => !(await import('/src/ui/runtime.ts')).saveIsBusy())
    await page.evaluate(async raw => {
      const runtime = await import('/src/ui/runtime.ts'); runtime.stopLoop()
      const { Game } = await import('/src/core/economy/game.ts')
      const { deserialize } = await import('/src/core/save/save.ts')
      const { useUI } = await import('/src/ui/store.ts')
      const { useStudio } = await import('/src/ui/studio/studioStore.ts')
      const { useSheets } = await import('/src/ui/kit/MobileSheet.tsx')
      if (!runtime.replaceGame(new Game(deserialize(raw)))) throw new Error('Could not install help fixture')
      runtime.stopLoop()
      useUI.getState().setSettings({ guide: false, reduceMotion: true, performanceWarnings: false, music: 0, sfx: 0, geometrySound: false, layout: 'auto' })
      useUI.setState({ modal: null, toasts: [] }); useUI.getState().openStudio('d360')
      window.helpQA = { useUI, useStudio, useSheets }
    }, raw)
    await page.waitForFunction(() => window.helpQA.useStudio.getState().designId === 'd360')
    await page.waitForFunction(() => document.querySelector('.studio-stage')?.dataset.economyPending === 'false')
    await page.evaluate(() => { window.helpQA.doc = JSON.stringify(window.helpQA.useStudio.getState().doc) })
    const studio = async () => {
      await page.evaluate(() => { const q = window.helpQA; q.useUI.getState().setView('studio'); q.useStudio.getState().setTool('select'); q.useSheets.setState({ open: { studio: 'main' } }) })
      await page.locator('[data-wiki-article=overlap]').first().waitFor()
    }
    const follow = async (trigger, id, section, keyboard = false) => {
      const before = await trigger.evaluate(el => { window.helpDetails = el.closest('details'); return window.helpDetails?.open })
      if (keyboard) { await trigger.focus(); await page.keyboard.press('Enter') } else if (touch) await trigger.tap(); else await trigger.click()
      await page.locator('#calculation-' + id).waitFor()
      await page.waitForFunction(({ id, section }) => document.activeElement?.id === `wiki-${id}-${section}`, { id, section })
      check(`${w}: ${id}/${section} keeps the disclosure unchanged`, before === await page.evaluate(() => window.helpDetails?.open))
      check(`${w}: ${id}/${section} preserves the document`, await page.evaluate(() => JSON.stringify(window.helpQA.useStudio.getState().doc) === window.helpQA.doc))
    }
    for (const locale of ['zh-CN', 'en-US']) for (const fontScale of [1, 1.5]) {
      await page.evaluate(({ locale, fontScale }) => window.helpQA.useUI.getState().setSettings({ locale, fontScale }), { locale, fontScale })
      await studio()
      const overlap = page.locator('[data-testid=core-overlap]').first()
      await overlap.locator('summary').first().click()
      await overlap.locator('[data-overlap-count]').first().waitFor()
      check(`${w} ${locale} ${fontScale}: overlap contains data without the paragraph`, await overlap.locator('.an-sub-note').count() === 0 && await overlap.locator('[data-overlap-count]').count() > 0)
      if (!touch) {
        await overlap.locator('.help').hover()
        await page.locator('.tip-summary').last().waitFor()
        const text = await page.locator('.tip-summary').last().innerText()
        check(`${locale} ${fontScale}: concise overlap hover`, text.length < 180 && !text.includes('^'))
        if (locale === 'zh-CN' && fontScale === 1) await page.screenshot({ path: path.join(out, `${engine}-hover-${w}.png`) })
        await page.locator('.tip button[aria-label]').last().click()
        await page.mouse.move(0, 0)
        await page.locator('.tip-summary').waitFor({ state: 'hidden' })
      }
      if (locale === 'zh-CN' && fontScale === 1) {
        await overlap.screenshot({ path: path.join(out, `${engine}-overlap-${w}.png`) })
        await page.screenshot({ path: path.join(out, `${engine}-workshop-${w}.png`) })
      }
      await follow(overlap.locator('.help'), 'overlap', 'counting', !touch && fontScale === 1.5)
      const content = await page.locator('.wiki-article').innerText()
      check(`${w} ${locale} ${fontScale}: complete overlap rules`, content.includes('0.9') && !/\{\w+\}|wiki\.[\w.-]+/.test(content))
      const geometry = await page.locator('.wiki-reader').evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }))
      check(`${w} ${locale} ${fontScale}: wiki reading fits`, geometry.scroll <= geometry.width + 1)
      if (locale === 'zh-CN' && fontScale === 1) await page.screenshot({ path: path.join(out, `${engine}-wiki-${w}.png`) })
      await studio()
      await page.locator('#studio-global-tab').click()
      await follow(page.locator('#studio-global-panel [data-wiki-article=workshop-analysis]').first(), 'workshop-analysis', 'attributes')
      await studio()
      await page.evaluate(() => { window.helpQA.useStudio.getState().setTool('paint'); window.helpQA.useSheets.setState({ open: {} }) })
      const options = page.locator('.paint-mobile-options')
      if (await options.isVisible()) await options.click()
      await follow(page.locator('[data-wiki-section=precision]'), 'painting', 'precision')
      cases.push({ w, h, locale, fontScale, touch })
    }
    await page.evaluate(() => { const q = window.helpQA; q.useUI.getState().setSettings({ locale: 'zh-CN', fontScale: 1 }); q.useUI.getState().setModal({ kind: 'settings', tab: 'save' }) })
    await follow(page.locator('[data-wiki-article=saves]').first(), 'saves', 'slots')
    check(`${w}: save help closes the blocking dialog`, await page.locator('.modal').count() === 0)
    await page.evaluate(() => window.helpQA.useUI.getState().setModal({ kind: 'share', designId: 'd360' }))
    await follow(page.locator('.sigil-share [data-wiki-article=sharing]').first(), 'sharing', 'images')
    check(`${w}: sharing help closes the blocking dialog`, await page.locator('.modal').count() === 0)
    await context.close()
  }
  check('No uncaught browser exceptions', errors.length === 0)
} catch (error) {
  if (page && !page.isClosed()) await page.screenshot({ path: path.join(out, `${engine}-failure.png`) }).catch(() => {})
  throw error
} finally {
  await writeFile(path.join(out, `${engine}-results.json`), JSON.stringify({ engine, version: browser.version(), checks, cases, errors, realDevices: 0 }, null, 2))
  await browser.close()
}
console.log(JSON.stringify({ engine, checks: checks.length, cases: cases.length, errors }))
