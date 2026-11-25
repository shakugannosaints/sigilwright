import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5195'
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] })
const reopened = []
try {
  for (const [width, height] of [[390, 844], [844, 390]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
    await silenceBrowserContext(context)
    const page = await context.newPage()
    await page.goto(base)
    await page.locator('.ts-go').tap()
    await page.locator('.studio-stage').waitFor()
    await page.waitForFunction(async () => !(await import('/src/ui/runtime.ts')).saveIsBusy())
    await page.evaluate(async () => {
      const fixture = await import('/tests/fixtures/mobile-experience.ts')
      fixture.seedMobileExperience()
      fixture.useUI.setState({ modal: null, toasts: [] })
    })
    const nav = view => page.locator(`.m-nav [data-guide="nav-${view}"]`).tap()
    for (const [view, id] of [['blueprint', 'bp'], ['studio', 'studio'], ['ley', 'ley'], ['album', 'album'], ['stars', 'ward'], ['codex', 'codex']]) {
      // The portfolio unlocks at the final ward tier, when the promotion drawer retires.
      if (view === 'stars') await page.evaluate(async () => {
        const { game } = await import('/src/ui/runtime.ts')
        game.state.ward = 5
        game.invalidate()
      })
      await nav(view)
      const sheet = page.locator(`[data-sheet="${id}"]`)
      const tabs = sheet.locator('.m-sheet-tab')
      await tabs.first().waitFor()
      for (const tab of await tabs.all()) {
        await tab.tap()
        const close = sheet.locator('.m-sheet-close')
        await close.tap()
        assert.equal(await tab.getAttribute('aria-expanded'), 'false')
        await tab.tap()
        await close.waitFor()
        await nav('library')
        await page.locator('.library-view').waitFor()
        await nav(view)
        await tab.waitFor()
        if (await tab.getAttribute('aria-expanded') === 'true') {
          reopened.push([width, view, await tab.textContent()])
          await close.tap()
        }
      }
      console.log(width, view, 'checked')
    }
    await context.close()
  }
  assert.deepEqual(reopened, [], 'A drawer reopened after leaving its view')
} finally {
  await browser.close()
}
