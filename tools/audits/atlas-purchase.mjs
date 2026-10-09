// Uses the isolated font-size fixture; no player saves are accessed.
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const base = process.argv[2] ?? 'http://127.0.0.1:4207'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/atlas-purchase-20261009')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const reports = [], errors = []
const check = (label, ok, detail) => { reports.push({ label, ok, detail }); if (!ok) throw new Error(`${label}: ${JSON.stringify(detail)}`) }
try {
  for (const locale of ['zh-CN', 'en-US']) for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/tests/fixtures/font-size.html`)
    await page.waitForSelector('.cx-tabs')
    await page.evaluate(async ({ locale, width }) => {
      const { game } = await import('/src/ui/runtime.ts')
      const { useUI } = await import('/src/ui/store.ts')
      const { setLocale } = await import('/src/i18n/index.ts')
      game.state.named = {}; game.state.res.insight = new game.state.res.insight.constructor('1e210'); game.invalidate()
      useUI.getState().setSettings({ fontScale: 1.5, layout: width < 600 ? 'mobile' : 'desktop', locale })
      setLocale(locale)
    }, { locale, width })
    await page.locator('.cx-tabs button').nth(3).click()
    const first = page.locator('.cx-named-card').first()
    const buy = first.locator('.cx-named-purchase button')
    await buy.waitFor()
    check(`${locale}/${width}: purchase enabled`, await buy.isEnabled())
    await buy.click()
    await page.waitForSelector('.cx-named-card.found')
    check(`${locale}/${width}: purchased entry recorded`, await first.locator('.cx-named-purchase').count() === 0)
    const curio = page.locator('.cx-curio').first()
    await curio.locator('.cx-named-purchase button').click()
    const term = curio.locator('.cx-curio-reward .glossary-term').first()
    await term.click()
    await page.waitForSelector('[role="tooltip"]')
    const text = await page.locator('[role="tooltip"]').last().innerText()
    check(`${locale}/${width}: reward definition opens`, /首次|first/.test(text), text)
    await page.evaluate(async () => {
      const { useUI } = await import('/src/ui/store.ts')
      const { useTipStore } = await import('/src/ui/kit/Tip.tsx')
      useUI.setState({ toasts: [] }); useTipStore.getState().clear()
    })
    await page.mouse.move(0, 0)
    await page.waitForTimeout(150)
    const overflow = await page.locator('.cx-named-purchase').evaluateAll(rows => rows.filter(row => row.scrollWidth > row.clientWidth + 2).length)
    check(`${locale}/${width}: purchase controls fit at 150% font`, overflow === 0, overflow)
    await page.screenshot({ path: resolve(output, `${locale}-${width}.png`) })
    await page.close()
  }
  check('no browser errors', errors.length === 0, errors)
} finally {
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ reports, errors }, null, 2))
  await browser.close()
}
console.log(`${reports.length} checks passed`)
