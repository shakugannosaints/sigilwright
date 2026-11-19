// Uses only the in-memory font fixture; never loads or overwrites player saves.
// node tools/audits/panel-layout.mjs http://127.0.0.1:4205 F:/temp/codex/panel-layout
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const base = process.argv[2] ?? 'http://127.0.0.1:4205'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/panel-layout')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
const reports = [], errors = []
page.on('pageerror', e => errors.push(e.message))
const check = (label, ok, detail) => { reports.push({ label, ok, detail }); if (!ok) throw new Error(`${label}: ${JSON.stringify(detail)}`) }
const prefs = () => page.evaluate(async () => (await import('/src/ui/store.ts')).useUI.getState().settings)
const ids = () => page.locator('.resource-cell').evaluateAll(cells => cells.map(e => e.dataset.resource))
async function settings(value) { await page.evaluate(async value => (await import('/src/ui/store.ts')).useUI.getState().setSettings(value), value); await page.waitForTimeout(180) }
async function view(value) { await page.evaluate(async value => (await import('/src/ui/store.ts')).useUI.getState().setView(value), value); await page.waitForTimeout(200) }
const panel = id => page.locator(`[data-panel="${id}"]`)
async function resize(id, dx) {
  const handle = panel(id).locator('.side-panel-resize')
  await handle.hover({ position: { x: 4, y: 40 } })
  const box = await handle.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 40)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + 40, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(120)
}

try {
  await page.goto(`${base}/tests/fixtures/font-size.html`)
  await page.waitForSelector('.resource-bar')
  await settings({ layout: 'desktop', fontScale: 1.5, uiScale: 1, panels: {}, resourceOrder: ['crown', 'mana', 'fire'] })
  await page.evaluate(() => document.fonts.ready)
  const before = await ids()
  const available = await page.evaluate(async () => {
    const { game } = await import('/src/ui/runtime.ts')
    const { defaultResourceOrder } = await import('/src/ui/shell/resourceOrder.ts')
    return defaultResourceOrder(game, {})
  })
  check('all available resources, legacy sorting retained', before.length === available.length && available.every(id => before.includes(id)) && before.slice(0, 3).join() === 'crown,mana,fire', before)
  const grip = page.locator('[data-resource=crown] .resource-grip'), start = await grip.boundingBox()
  const target = await page.locator('[data-resource=fire]').boundingBox()
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 }); await page.mouse.up()
  await page.waitForTimeout(120)
  const dragged = await ids(), saved = await prefs()
  check('pointer drag sorts and persists once released', dragged.indexOf('crown') > 0 && saved.resourceOrder.join() === dragged.join(), dragged)
  await page.locator('[data-resource=fire] .resource-grip').focus(); await page.keyboard.press('End')
  check('keyboard sorting reaches the end', (await ids()).at(-1) === 'fire')
  await page.locator('[data-resource=fire] .resource-grip').focus(); await page.keyboard.press('Home')
  check('keyboard sorting reaches the start', (await ids())[0] === 'fire')
  const cancelBefore = (await prefs()).resourceOrder
  const cancel = await page.locator('[data-resource=fire] .resource-grip').boundingBox()
  await page.mouse.move(cancel.x + 5, cancel.y + 10); await page.mouse.down(); await page.mouse.move(cancel.x + 300, cancel.y + 10)
  await page.keyboard.press('Escape'); await page.mouse.up()
  check('cancelled sorting leaves saved order intact', (await prefs()).resourceOrder.join() === cancelBefore.join())
  await page.reload(); await page.waitForSelector('.resource-bar')
  check('resource order survives reload', (await ids()).join() === cancelBefore.join())

  await view('blueprint')
  const workingArea = page.locator('.bp-workarea')
  const original = await workingArea.boundingBox()
  await panel('blueprint.left').locator('.side-panel-toggle').click()
  await page.waitForTimeout(120)
  const leftClosed = await workingArea.boundingBox()
  await panel('blueprint.right').locator('.side-panel-toggle').click()
  await page.waitForTimeout(120)
  const bothClosed = await workingArea.boundingBox()
  check('each collapse expands the usable blueprint canvas', leftClosed.width > original.width + 150 && bothClosed.width > leftClosed.width + 150, { original, leftClosed, bothClosed })
  await panel('blueprint.right').locator('.side-panel-toggle').click()
  await resize('blueprint.right', -80)
  const bpWidth = (await prefs()).panels['blueprint.right'].width
  check('dragging the inner edge changes panel width', Math.abs(bpWidth - 380) <= 2, bpWidth)
  await settings({ uiScale: 1.25 })
  await resize('blueprint.right', -50)
  check('resize compensates for interface zoom', Math.abs((await prefs()).panels['blueprint.right'].width - (bpWidth + 40)) <= 2)
  await panel('blueprint.right').locator('.side-panel-resize').focus(); await page.keyboard.press('Home')
  check('Home restores the original width', (await prefs()).panels['blueprint.right'].width === 300)
  await view('studio')
  await panel('studio.right').locator('.side-panel-toggle').click()
  check('layouts are independent per page', (await prefs()).panels['blueprint.left'].collapsed && (await prefs()).panels['studio.right'].collapsed)
  await view('blueprint')
  check('returning restores the left collapse', await panel('blueprint.left').getAttribute('data-collapsed') === 'true')
  await page.reload(); await page.waitForSelector('.resource-bar'); await view('blueprint')
  check('sidebar preferences survive reload', await panel('blueprint.left').getAttribute('data-collapsed') === 'true')
  await page.evaluate(async () => { const { focusSearchElement } = await import('/src/ui/kit/PageSearch.tsx'); focusSearchElement(document.querySelector('.lib-item')) })
  await page.waitForTimeout(150)
  check('search reveals a collapsed library target', await panel('blueprint.left').getAttribute('data-collapsed') === 'false')
  await page.setViewportSize({ width: 900, height: 640 })
  await settings({ uiScale: 1.5, panels: { 'blueprint.left': { width: 440, collapsed: false }, 'blueprint.right': { width: 480, collapsed: false } } })
  const narrow = await workingArea.boundingBox()
  check('maximum preferences leave usable canvas at narrow zoom', narrow.width >= 160 && narrow.height >= 200 && narrow.x + narrow.width <= 902, narrow)
  await view('studio'); await panel('studio.right').locator('.side-panel-toggle').click()
  const rail = await panel('studio.left').boundingBox(), stage = await page.locator('.studio-stage').boundingBox()
  check('short studio keeps its complete toolbar within the canvas', rail.y >= stage.y && rail.y + rail.height <= stage.y + stage.height, { rail, stage })
  await page.locator('[data-tool="group-shape"]').click()
  await page.waitForTimeout(150)
  const popup = await page.locator('.tool-group-pop').boundingBox()
  check('short studio tool menu fits the canvas', popup.x >= stage.x && popup.x + popup.width <= stage.x + stage.width + 2 && popup.y >= stage.y && popup.y + popup.height <= stage.y + stage.height + 2, { popup, stage })
  await page.locator('.tool-group-pop [data-tool=square]').click()
  check('folded menu still selects its requested drawing tool', await page.evaluate(async () => (await import('/src/ui/studio/studioStore.ts')).useStudio.getState().tool) === 'square')
  for (const [name, id] of [['codex','codex.right'], ['ley','ley.right'], ['album','album.right'], ['stars','stars.right']]) {
    if (name === 'stars') await page.evaluate(async () => { const { game } = await import('/src/ui/runtime.ts'); game.state.ward = 5; game.invalidate() })
    await view(name); await panel(id).locator('.side-panel-toggle').click()
    check(`${name} panel collapses`, await panel(id).getAttribute('data-collapsed') === 'true')
    await panel(id).locator('.side-panel-toggle').click()
    check(`${name} panel expands`, await panel(id).getAttribute('data-collapsed') === 'false')
  }
  await page.setViewportSize({ width: 390, height: 844 }); await settings({ layout: 'mobile', uiScale: 1 })
  await view('blueprint')
  check('mobile uses drawers instead of desktop panel chrome', await page.locator('.side-panel-shell').count() === 0 && await page.locator('.m-sheet').count() > 0)
  const mobileScroll = await page.locator('.resource-list').evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }))
  check('mobile has a scrollable complete resource list', (await ids()).length === available.length && mobileScroll.scroll > mobileScroll.width, mobileScroll)
  // Real touch events confirm that grips use the same sorting path on phones.
  await page.locator('.resource-list').evaluate(el => el.scrollLeft = 0)
  const mobileBefore = await ids(), a = await page.locator('.resource-grip').first().boundingBox(), b = await page.locator('.resource-cell').nth(1).boundingBox()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x + a.width / 2, y: a.y + a.height / 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check('touch drag sorts mobile resources', (await ids())[0] !== mobileBefore[0])
  await page.screenshot({ path: resolve(output, 'mobile.png') })
  await page.setViewportSize({ width: 1600, height: 1000 }); await settings({ layout: 'desktop', uiScale: 1, fontScale: 1.3, panels: {} })
  // A deterministic onboarding step exercises the real halo and hidden-panel fallback.
  await view('blueprint')
  await page.evaluate(async () => {
    const { game, replaceGame } = await import('/src/ui/runtime.ts'), { Game } = await import('/src/core/economy/game.ts'), { R } = await import('/src/core/registry/index.ts'), { useUI } = await import('/src/ui/store.ts')
    const target = R.guide.must('g.ink')
    const fresh = new Game(), doc = game.state.designs[game.state.designOrder[0]].doc
    const did = fresh.createDesign('教程验证', doc)
    fresh.addNode('sigil', 100, 180, did)
    fresh.state.guide.done = R.guide.all().filter(s => s.order < target.order).map(s => s.id)
    replaceGame(fresh); useUI.setState({ view: 'blueprint' }); useUI.getState().setSettings({ guide: true, panels: { 'blueprint.right': { width: 300, collapsed: true } } })
  })
  await page.waitForSelector('.guide-tip')
  const tip = await page.locator('.guide-tip').innerText()
  check('tutorial asks to expand the hidden target sidebar', tip.includes('先展开') && tip.includes('升级'), tip)
  await panel('blueprint.right').locator('.side-panel-toggle').click()
  await page.waitForTimeout(250)
  const halo = await page.locator('.guide-halo').boundingBox(), anchor = await page.locator('[data-guide="upg-u.ink"]').boundingBox()
  check('tutorial halo returns to the real control after expansion', Math.abs(halo.x - (anchor.x - 4)) < 3 && Math.abs(halo.width - (anchor.width + 8)) < 3, { halo, anchor })
  await page.evaluate(async () => {
    const { game } = await import('/src/ui/runtime.ts'), { R } = await import('/src/core/registry/index.ts')
    const target = R.guide.must('g.storage')
    game.state.guide.done = R.guide.all().filter(s => s.order < target.order).map(s => s.id); game.invalidate()
  })
  await page.waitForTimeout(300)
  const headerTargets = await page.evaluate(() => {
    const resource = document.querySelector('.resource-bar').getBoundingClientRect(), halo = document.querySelector('.guide-halo').getBoundingClientRect(), tip = document.querySelector('.guide-tip').getBoundingClientRect(), goal = document.querySelector('.guide-bar').getBoundingClientRect()
    return { aligned: Math.abs(halo.top - (resource.top - 4)) < 3 && Math.abs(halo.width - (resource.width + 8)) < 3, separated: tip.top >= goal.bottom + 6 }
  })
  check('storage tutorial highlights the full new resource bar and avoids the goal', headerTargets.aligned && headerTargets.separated, headerTargets)
  await page.screenshot({ path: resolve(output, 'tutorial.png') })
} catch (e) {
  errors.push(e.message)
  await page.screenshot({ path: resolve(output, 'failure.png') }).catch(() => {})
} finally {
  await browser.close()
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ reports, errors }, null, 2))
}
console.log(`${reports.length} interaction checks; ${reports.filter(r => !r.ok).length} failures; ${errors.length} errors`)
if (errors.length || reports.some(r => !r.ok)) process.exitCode = 1
