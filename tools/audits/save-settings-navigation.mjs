// This fixture isolates its save data in sessionStorage; never uses player saves.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'
const base = process.argv[2] ?? 'http://127.0.0.1:4208'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/save-settings-navigation-20261009')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const checks = [], errors = []
const check = (name, ok) => { checks.push({ name, ok }); assert.ok(ok, name) }
try {
  for (const locale of ['zh-CN', 'en-US']) for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, hasTouch: width < 600 })
    await silenceBrowserContext(context)
    const page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/tests/fixtures/save-slots.html`)
    await page.waitForSelector('.title-screen')
    // The fixture's debug snapshot wraps over the app header on phone widths.
    await page.locator('[data-testid=slot-snapshot]').evaluate(el => el.parentElement.remove())
    await page.evaluate(async ({ locale, width }) => {
      const runtime = await import('/src/ui/runtime.ts')
      await runtime.initializeSaves()
      const { useUI } = await import('/src/ui/store.ts')
      useUI.getState().setSettings({ locale, fontScale: 1.5, layout: width < 600 ? 'mobile' : 'desktop' })
      useUI.getState().setView('title')
    }, { locale, width })
    const prefix = `${locale}/${width}`
    check(`${prefix}: saved progress present`, await page.evaluate(async () => (await import('/src/ui/runtime.ts')).game.state.life.playTime >= 60))
    check(`${prefix}: no title delete button`, await page.locator('.title-screen').getByRole('button',{ name: /删除|delete/i }).count() === 0)
    await page.locator('.title-screen .save-status-button').click()
    await page.locator('.save-slots').waitFor()
    check(`${prefix}: management opens settings save tab`, await page.locator('[data-settings-panel]').getAttribute('data-settings-panel') === 'save')
    check(`${prefix}: import and export present`, await page.locator('.set-code textarea').count() === 2)
    check(`${prefix}: exactly one dialog`, await page.locator('[role=dialog]').count() === 1)
    await page.keyboard.press('Escape')
    await page.locator('.ts-settings').click()
    check(`${prefix}: normal settings opens interface tab`, await page.locator('[data-settings-panel]').getAttribute('data-settings-panel') === 'general')
    if (await page.locator('.set-category select').isVisible()) await page.locator('.set-category select').selectOption('save')
    else await page.locator('[data-settings-tab=save]').click()
    check(`${prefix}: same save controls from settings`, await page.locator('.save-slot-picker button').count() === 3 && await page.locator('.set-code textarea').count() === 2)
    await page.locator('.save-slot-delete').first().click()
    check(`${prefix}: slot deletion still asks confirmation`, await page.locator('.modal-acts .danger').count() === 1)
    await page.keyboard.press('Escape')
    check(`${prefix}: cancelling deletion retains progress`, await page.evaluate(async () => (await import('/src/ui/runtime.ts')).game.state.life.playTime >= 60))
    if (locale === 'zh-CN' && width === 1440) {
      await page.evaluate(async () => {
        const runtime = await import('/src/ui/runtime.ts')
        const { Game } = await import('/src/core/economy/game.ts')
        await runtime.replaceSaveSlotPersisted(2, new Game())
        const { useUI } = await import('/src/ui/store.ts')
        useUI.getState().setModal({ kind: 'settings', tab: 'save' })
      })
      await page.locator('.save-slot-picker button').nth(1).click()
      await page.locator('.save-slot-delete').click()
      await page.locator('.modal-acts .danger').click()
      await page.locator('.save-slots').waitFor()
      check('deleting inactive slot returns to settings save tab', await page.locator('[data-settings-panel]').getAttribute('data-settings-panel') === 'save')
      check('active slot retained after other slot deletion', await page.evaluate(async () => {
        const runtime = await import('/src/ui/runtime.ts')
        return runtime.activeSaveSlot() === 1 && runtime.game.state.life.playTime >= 60
      }))
    } else {
      await page.locator('.title-screen .save-status-button').click()
      await page.locator('.save-slots').waitFor()
    }
    await page.screenshot({ path: resolve(output, `${locale}-${width}.png`) })
    await context.close()
  }
  check('no browser errors', errors.length === 0)
} finally {
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ checks, errors }, null, 2))
  await browser.close()
}
console.log(`${checks.length} checks passed`)
