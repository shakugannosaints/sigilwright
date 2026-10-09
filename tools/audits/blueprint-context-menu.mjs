// Real input plus native-event ordering checks; the fixture uses in-memory saves.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:4208'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/blueprint-context-menu-20261009')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const reports = [], errors = []
const check = (label, ok) => { reports.push({ label, ok }); assert.ok(ok, label) }
try {
  for (const populated of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto(`${base}/tests/fixtures/blueprint-empty.html?blueprint=1`)
    await page.waitForTimeout(500)
    await page.evaluate(async () => {
      const { useUI } = await import('/src/ui/store.ts')
      useUI.getState().setView('blueprint')
    })
    await page.waitForSelector('.react-flow__pane')
    await page.evaluate(async populated => {
      const { installLongPress } = await import('/src/ui/kit/touch.ts')
      installLongPress()
      if (populated) {
        const { game } = await import('/src/ui/runtime.ts')
        const { emptyDoc } = await import('/src/core/sigil/types.ts')
        game.createDesign('Menu regression', emptyDoc())
        game.addNode('altar', 0, 0)
      }
    }, populated)
    const prefix = populated ? 'populated' : 'empty'
    await page.waitForTimeout(200)
    const point = await page.evaluate(() => {
      const pane = document.querySelector('.react-flow__pane')
      for (const x of [730, 600, 850, 950]) for (const y of [450, 300, 600]) {
        if (document.elementFromPoint(x, y) === pane) return { x, y }
      }
      throw new Error('No visible blank pane point')
    })
    const nativeMenu = async extra => page.locator('.react-flow__pane').evaluate((el, { point, extra }) => {
      const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: point.x, clientY: point.y })
      Object.assign(ev, extra)
      el.dispatchEvent(ev)
    }, { point, extra })
    const opened = () => page.locator('.palette').isVisible()
    const close = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(30) }
    await page.mouse.click(point.x, point.y, { button: 'right' })
    check(`${prefix}: right click opens palette`, await opened())
    await close()
    // Keyboard menus and synthetic long press have no d3 mouseup gesture.
    await nativeMenu({})
    check(`${prefix}: native menu without pan callback`, await opened())
    await close()
    await page.mouse.move(point.x, point.y)
    await page.mouse.down({ button: 'right' })
    await nativeMenu({})
    check(`${prefix}: press-time event waits for release`, await page.locator('.palette').count() === 0)
    await page.mouse.up({ button: 'right' })
    check(`${prefix}: press-time event opens after release`, await opened())
    await close()
    const viewport = () => page.locator('.react-flow__viewport').getAttribute('style')
    const before = await viewport()
    await page.mouse.move(point.x, point.y)
    await page.mouse.down({ button: 'right' })
    await nativeMenu({})
    await page.mouse.move(point.x + 80, point.y + 45, { steps: 8 })
    await page.mouse.up({ button: 'right' })
    check(`${prefix}: right drag pans`, before !== await viewport())
    check(`${prefix}: right drag does not open palette`, await page.locator('.palette').count() === 0)
    await page.mouse.click(point.x, point.y, { button: 'right' })
    check(`${prefix}: click after drag opens palette`, await opened())
    await close()
    await nativeMenu({ swLongPress: true })
    check(`${prefix}: desktop long press opens palette`, await opened())
    await close()
    if (populated) {
      await page.locator('.bpn-head').first().click({ button: 'right' })
      await page.locator('[role=menu]').waitFor({ timeout: 3000 })
      check('node actions still open', await page.locator('[role=menu]').isVisible())
      check('node right click does not open blank palette', await page.locator('.palette').count() === 0)
      await close()
    }
    await page.evaluate(async () => {
      const { useUI } = await import('/src/ui/store.ts')
      useUI.getState().setSettings({ fontScale: 1.5, panels: { 'blueprint.left': { collapsed: true, width: 280 }, 'blueprint.right': { collapsed: true, width: 300 } } })
    })
    await page.mouse.click(point.x, point.y, { button: 'right' })
    check(`${prefix}: collapsed panels and large font`, await opened())
    await page.screenshot({ path: resolve(output, `${prefix}.png`) })
    await page.close()
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 850 }, hasTouch: true, isMobile: true })
  await mobile.goto(`${base}/tests/fixtures/blueprint-empty.html?blueprint=1`)
  await mobile.waitForTimeout(500)
  await mobile.evaluate(async () => {
    const { useUI } = await import('/src/ui/store.ts')
    useUI.getState().setView('blueprint')
  })
  await mobile.waitForSelector('.react-flow__pane')
  await mobile.evaluate(async () => {
    const { installLongPress } = await import('/src/ui/kit/touch.ts')
    installLongPress()
  })
  const pane = mobile.locator('.react-flow__pane'), box = await pane.boundingBox()
  const touch = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, pointerType: 'touch', isPrimary: true, pointerId: 19, bubbles: true }
  await pane.dispatchEvent('pointerdown', touch)
  await mobile.waitForSelector('.palette')
  check('phone timed long press opens palette', await mobile.locator('.palette').isVisible())
  await pane.dispatchEvent('pointerup', touch)
  await mobile.close()
  check('no page errors', errors.length === 0)
} finally {
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ reports, errors }, null, 2))
  await browser.close()
}
console.log(`${reports.length} checks passed`)
