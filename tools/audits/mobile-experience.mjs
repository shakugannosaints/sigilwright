import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5195'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-mobile-experience')
const engine = process.env.MOBILE_ENGINE ?? 'chromium'
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const browser = engine === 'webkit' ? await webkit.launch({ headless: true, ...(process.env.WEBKIT_PATH ? { executablePath: process.env.WEBKIT_PATH } : {}) })
  : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const checks = [], layouts = [], errors = []
const check = (name, value) => { assert.ok(value, name); checks.push(name) }
let current
async function open(w, h, touch = true) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', deviceScaleFactor: 1 })
  await silenceBrowserContext(context)
  const page = await context.newPage(); current = page
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.locator('button.ts-go').click()
  await page.locator('.studio-stage').waitFor()
  await page.evaluate(async () => {
    const { useUI } = await import('/src/ui/store.ts')
    useUI.getState().setSettings({ guide: false, reduceMotion: true, music: 0, sfx: 0 })
    window.mobileQA = await import('/tests/fixtures/mobile-experience.ts')
  })
  return { page, context }
}
const seed = page => page.evaluate(() => window.mobileQA.seedMobileExperience())
const shot = (page, name) => page.screenshot({ path: path.join(out, `${engine}-${name}.png`), animations: 'disabled' })
async function pointers(page, events, selector = '.ley-svg') {
  if (engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    for (const [type, points] of events) await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    await cdp.detach()
  } else {
    // WebKit exposes single-contact taps; dispatch Pointer Events for the state-machine checks.
    let last = new Map()
    for (const [type, points] of events) {
      await page.evaluate(({ type, points, previous, selector }) => {
        const old = new Map(previous), next = new Map(points.map(p => [p.id, p]))
        const svg = document.querySelector(selector)
        for (const p of points) {
          const kind = old.has(p.id) ? 'pointermove' : 'pointerdown'
          svg.dispatchEvent(new PointerEvent(kind, { pointerType: 'touch', pointerId: p.id, isPrimary: p.id === 1, clientX: p.x, clientY: p.y, bubbles: true, button: 0, buttons: 1 }))
        }
        for (const [id, p] of old) if (!next.has(id)) svg.dispatchEvent(new PointerEvent(type === 'touchCancel' ? 'pointercancel' : 'pointerup', { pointerType: 'touch', pointerId: id, clientX: p.x, clientY: p.y, bubbles: true, button: 0 }))
      }, { type, points, previous: [...last], selector })
      last = new Map(points.map(p => [p.id, p]))
    }
  }
}
try {
  const { page, context } = await open(390, 844)
  check('Browser audio output disabled before gameplay', await page.evaluate(async () => {
    const audio = new Audio(); await audio.play()
    const AC = window.AudioContext ?? window.webkitAudioContext
    if (!AC) return audio.muted && audio.volume === 0
    const ctx = new AC(); await ctx.resume()
    const silent = audio.muted && audio.volume === 0 && ctx.destination.gain?.value === 0
    await ctx.close(); return silent
  }))
  await page.locator('.studio-canvas').tap({ position: { x: 190, y: 220 } })
  await page.waitForFunction(() => window.mobileQA.useStudio.getState().solveReady)
  await page.evaluate(() => window.mobileQA.useUI.getState().setSettings({ guide: false }))
  await page.locator('[data-guide=save]').tap()
  await page.waitForFunction(() => window.mobileQA.game.state.designOrder.length === 1)
  await page.locator('[data-guide=nav-blueprint]').tap()
  await page.locator('[data-guide=sheet-library]').tap()
  await page.locator('.lib-item').first().tap()
  await page.waitForFunction(() => window.mobileQA.game.state.blueprint.nodes.length === 2)
  if (await page.locator('[data-guide=sheet-library]').getAttribute('aria-expanded') === 'true') await page.locator('[data-guide=sheet-library]').tap()
  const node = await page.evaluate(() => window.mobileQA.game.state.blueprint.nodes.find(n => n.design)?.id)
  await page.locator(`.react-flow__node[data-id="${node}"] [data-handleid=fire]`).tap()
  await page.locator('.react-flow__node[data-id=n1] [data-handleid=in]').tap()
  await page.waitForFunction(() => window.mobileQA.game.state.blueprint.links.length === 1)
  check('New save: touch drawing, save, library placement and tap-to-connect', true)
  await page.locator('[data-guide=sheet-upgrades]').tap()
  check('Upgrade drawer is scrollable', await page.locator('.bp-upgrades').evaluate(el => getComputedStyle(el).overflowY === 'auto'))
  await shot(page, 'new-save-upgrades')

  await seed(page)
  await page.locator('.studio-touch-controls').getByRole('button', { name: '多选', exact: true }).tap()
  await page.locator('.studio-touch-controls').getByRole('button', { name: '全选', exact: true }).tap()
  check('Studio select-all is reachable by touch', await page.evaluate(() => window.mobileQA.useStudio.getState().selection.length === 2))
  await page.locator('.studio-touch-controls').getByRole('button', { name: '清空选择', exact: true }).tap()
  check('Studio clear selection is reachable by touch', await page.evaluate(() => window.mobileQA.useStudio.getState().selection.length === 0))
  await page.evaluate(() => window.mobileQA.useStudio.getState().setTool('circle'))
  const draft = await page.evaluate(() => JSON.stringify(window.mobileQA.useStudio.getState().doc))
  await pointers(page, [['touchStart', [{ id: 1, x: 130, y: 340 }]], ['touchMove', [{ id: 1, x: 180, y: 390 }]], ['touchStart', [{ id: 1, x: 180, y: 390 }, { id: 2, x: 240, y: 390 }]], ['touchMove', [{ id: 1, x: 160, y: 370 }, { id: 2, x: 280, y: 410 }]], ['touchEnd', [{ id: 1, x: 160, y: 370 }]], ['touchEnd', []]], '.studio-canvas svg[data-studio-layer=geometry]')
  check('Second finger cancels a provisional studio drawing', draft === await page.evaluate(() => JSON.stringify(window.mobileQA.useStudio.getState().doc)))
  await page.evaluate(() => window.mobileQA.useStudio.getState().setTool('paint'))
  await page.locator('[data-paint-tool=stroke]').tap()
  const strokePoint = await page.locator('.studio-canvas svg[data-studio-layer=geometry] circle[r="0.75"]').evaluate(el => { const p = new DOMPoint(.6, 0).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
  await page.touchscreen.tap(strokePoint.x, strokePoint.y)
  await page.waitForFunction(() => window.mobileQA.useStudio.getState().doc.shapes.some(s => s.paint?.length))
  check('Touch painting commits a coloured stroke', true)
  await shot(page, 'paint-touch')
  await page.evaluate(() => window.mobileQA.useUI.getState().setView('blueprint'))
  const openDrawer = page.locator('[data-sheet=bp].open .m-sheet-tab.on')
  if (await openDrawer.count()) await openDrawer.tap()
  await page.locator('.bp-touch-controls').getByRole('button', { name: '多选', exact: true }).tap()
  await page.locator('.bp-touch-controls').getByRole('button', { name: '全选', exact: true }).tap()
  check('Blueprint touch select-all', await page.locator('.react-flow__node.selected').count() === await page.evaluate(() => window.mobileQA.game.state.blueprint.nodes.length))
  await page.locator('.bp-touch-controls').getByRole('button', { name: '清空选择', exact: true }).tap()
  check('Blueprint touch clear selection', await page.locator('.react-flow__node.selected').count() === 0)
  await page.locator('.bp-touch-controls').getByRole('button', { name: '框选', exact: true }).tap()
  check('Blueprint explicit box mode', await page.locator('.bp-touch-controls').getByRole('button', { name: '框选', exact: true }).getAttribute('aria-pressed') === 'true')
  await page.locator('.bp-touch-controls').getByRole('button', { name: '框选', exact: true }).tap()
  check('Blueprint keeps browser gestures off the graph and camera controls', await page.evaluate(() => {
    const canvas = document.querySelector('.bp-graph-row')
    const control = document.querySelector('.react-flow__controls-zoomout')
    const gesture = name => new Event(name, { bubbles: true, cancelable: true })
    return getComputedStyle(canvas).touchAction === 'none'
      && !control.dispatchEvent(gesture('gesturestart')) && !control.dispatchEvent(gesture('gesturechange'))
      && document.querySelector('[data-guide=sheet-library]').dispatchEvent(gesture('gesturestart'))
  }))
  if (engine === 'chromium') {
    const zoom = () => page.locator('.react-flow__viewport').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)
    const pinch = (from, to) => pointers(page, [['touchStart', from], ['touchMove', to], ['touchEnd', []]])
    const close = [{ id: 1, x: 105, y: 330 }, { id: 2, x: 265, y: 330 }]
    const wide = [{ id: 1, x: 65, y: 330 }, { id: 2, x: 305, y: 330 }]
    const original = await zoom()
    const documentScale = await page.evaluate(() => visualViewport.scale)
    await pinch(close, wide)
    const larger = await zoom()
    await pinch(wide, close)
    check('Blueprint pinches in both directions without changing page scale',
      larger > original && await zoom() < larger && await page.evaluate(() => visualViewport.scale) === documentScale)
  }
  await page.locator('.react-flow__controls-fitview').tap()
  // Let React Flow's fit animation and post-touch mouse suppression finish.
  await page.waitForTimeout(550)
  const { dragId, sx, sy } = await page.locator('.react-flow__node .bpn-head').evaluateAll(heads => {
    for (const head of heads) {
      const rect = head.getBoundingClientRect(), sx = rect.left + rect.width / 2, sy = rect.top + rect.height / 2
      if (head.contains(document.elementFromPoint(sx, sy))) {
        return { dragId: head.closest('.react-flow__node').dataset.id, sx, sy }
      }
    }
    throw new Error('No visible node header to drag')
  })
  const nodeBefore = await page.evaluate(id => { const n = window.mobileQA.game.state.blueprint.nodes.find(n => n.id === id); return [n.x, n.y] }, dragId)
  await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 24, sy + 24, { steps: 6 }); await page.mouse.up()
  check('Mouse dragging resumes after a touch navigation sequence', await page.evaluate(({ id, before }) => { const n = window.mobileQA.game.state.blueprint.nodes.find(n => n.id === id); return n.x !== before[0] || n.y !== before[1] }, { id: dragId, before: nodeBefore }))
  await page.evaluate(() => window.mobileQA.useUI.getState().setView('ley'))
  await page.locator('.ley-svg').waitFor()
  const before = await page.evaluate(() => JSON.stringify(window.mobileQA.game.state.ley))
  const originalView = await page.locator('.ley-svg').getAttribute('viewBox')
  await pointers(page, [['touchStart', [{ id: 1, x: 140, y: 260 }, { id: 2, x: 240, y: 260 }]], ['touchMove', [{ id: 1, x: 100, y: 240 }, { id: 2, x: 280, y: 280 }]], ['touchEnd', [{ id: 1, x: 100, y: 240 }]], ['touchMove', [{ id: 1, x: 130, y: 250 }]], ['touchEnd', []]])
  check('Ley pinch changes the camera', originalView !== await page.locator('.ley-svg').getAttribute('viewBox'))
  check('Pinch and partial lift preserve ley geometry', before === await page.evaluate(() => JSON.stringify(window.mobileQA.game.state.ley)))
  await shot(page, 'ley-pinch')
  const albumId = await page.evaluate(() => window.mobileQA.seedAlbumSubmission())
  await page.locator('.al-slot').first().tap()
  check('Tapping a portfolio slot opens its sheet', await page.locator('[data-sheet=album] .m-sheet-tab').getAttribute('aria-expanded') === 'true')
  const submit = page.locator('.al-submit .primary')
  const submitStatus = page.locator('#album-submit-status')
  check('Portfolio explains collection before a design is picked', await submit.isDisabled() && (await submitStatus.textContent()).includes('请选择'))
  await page.locator('.al-row').filter({ hasText: '图录收录验证' }).tap()
  const originalInsight = await page.evaluate(() => {
    const { game } = window.mobileQA
    const old = game.state.res.insight.toString()
    game.state.res.insight = game.state.res.insight.mul(0)
    game.bus.emit('change', undefined)
    return old
  })
  const missingInsight = submitStatus.filter({ hasText: /未满足.*试制材料.*灵感/ })
  await missingInsight.waitFor()
  check('A disabled Portfolio action shows the missing currency without scrolling', await submit.isDisabled() && await missingInsight.evaluate(el => {
    const r = el.getBoundingClientRect()
    return r.top >= 0 && r.bottom <= innerHeight
  }))
  check('A funded earlier stage remains available as a free alternative', await page.getByRole('button', { name: '先领取免费入门与进阶认可' }).isEnabled())
  await page.getByRole('button', { name: '查看全部条件' }).tap()
  check('Portfolio requirements shortcut focuses the checklist', await page.locator('.al-reqs').evaluate(list =>
    list === document.activeElement && /未满足.*试制材料.*灵感/.test(list.textContent)))
  await page.evaluate(old => {
    const { game } = window.mobileQA
    game.state.res.insight = game.state.res.insight.add(old)
    game.bus.emit('change', undefined)
  }, originalInsight)
  await page.waitForFunction(() => document.querySelector('.al-submit .primary')?.disabled === false)
  check('Portfolio submit is immediately reachable with previews off', await submit.evaluate(button => {
    const r = button.getBoundingClientRect()
    return !button.disabled && r.top >= 0 && r.bottom <= innerHeight
      && button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }))
  await submit.tap()
  check('Portfolio records the accepted artwork', await page.evaluate(id => window.mobileQA.game.state.album.some(e => e.did === id && e.slot === 0), albumId))
  await page.locator('.al-rite-close').tap()
  await page.evaluate(() => {
    window.mobileShareCalls = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(navigator, 'share', { configurable: true, value: data => { window.mobileShareCalls.push({ name: data.files[0].name, size: data.files[0].size, active: navigator.userActivation?.isActive ?? true }); return Promise.reject(new DOMException('cancelled', 'AbortError')) } })
    window.mobileQA.useUI.getState().setModal({ kind: 'settings', tab: 'save' })
  })
  await page.locator('.save-transfer > summary').tap()
  await page.locator('.set-code-acts button').first().tap()
  check('Clipboard denial selects the export for manual copying', await page.locator('.set-code textarea[readonly]').evaluate(el => el.value.startsWith('SW1.') && el.selectionEnd - el.selectionStart === el.value.length))
  await page.getByRole('button', { name: '分享文件', exact: true }).tap()
  check('Prepared file share retains user activation and payload', await page.evaluate(() => window.mobileShareCalls.length === 1 && window.mobileShareCalls[0].size > 0 && window.mobileShareCalls[0].active))
  await page.evaluate(async () => {
    document.documentElement.style.setProperty('--safe-t', '24px'); document.documentElement.style.setProperty('--safe-b', '20px')
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: { width: 390, height: 320, offsetTop: 24, offsetLeft: 0 } })
    const { useDevice } = await import('/src/ui/kit/device.ts'); useDevice.getState().refresh()
  })
  await page.waitForFunction(() => { const r = document.querySelector('.modal')?.getBoundingClientRect(); return r && r.top >= 24 && r.bottom <= 345 })
  check('Keyboard and safe area keep the dialog in the visible viewport', await page.locator('.modal').evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 24 && r.bottom <= 345 }))
  await shot(page, 'keyboard-safe-area')
  await context.close()

  for (const [w, h] of process.env.MOBILE_FLOW_ONLY ? [] : [[320, 568], [390, 844], [430, 932], [844, 390], [820, 1180], [1180, 820], [1440, 900]]) {
    const { page, context } = await open(w, h, w !== 1440)
    await seed(page)
    for (const locale of ['zh-CN', 'en-US']) for (const fontScale of [1, 1.5]) {
      await page.evaluate(({ locale, fontScale }) => window.mobileQA.useUI.getState().setSettings({ locale, fontScale }), { locale, fontScale })
      await page.waitForTimeout(120)
      const measure = await page.evaluate(() => {
        const rect = sel => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null }
        return { stage: rect('.studio-stage'), rail: rect('.studio-tools'), save: rect('[data-guide=save]'), overflow: document.documentElement.scrollWidth > innerWidth, mobile: document.documentElement.classList.contains('is-mobile') }
      })
      layouts.push({ w, h, locale, fontScale, ...measure })
      check(`${w}x${h} ${locale} ${fontScale}: save visible`, measure.save.x >= 0 && measure.save.x + measure.save.width <= w + 1 && measure.save.y >= 0 && measure.save.y + measure.save.height <= h + 1)
      check(`${w}x${h} ${locale} ${fontScale}: viewport fits`, !measure.overflow && measure.stage.height > 0)
      if (w === 844 && h === 390) check(`${locale} ${fontScale}: short canvas >=180px`, measure.stage.height >= 180)
      await shot(page, `studio-${w}x${h}-${locale}-${fontScale}`)
    }
    for (const view of ['blueprint', 'ley', 'codex', 'stars', 'album', 'library']) {
      await page.evaluate(view => window.mobileQA.useUI.getState().setView(view), view)
      await page.waitForTimeout(100)
      check(`${w}x${h} ${view}: fits viewport`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await page.evaluate(() => { window.mobileQA.useUI.getState().setView('studio'); window.mobileQA.useStudio.getState().setTool('paint') })
    await page.waitForFunction(() => { const r = document.querySelector('[data-paint-toolbar]')?.getBoundingClientRect(); return r && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 })
    check(`${w}x${h}: painting controls reachable`, await page.locator('[data-paint-toolbar]').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 }))
    await shot(page, `paint-${w}x${h}-en-US-1.5`)
    await context.close()
  }
  check('No uncaught browser exceptions', errors.length === 0)
} catch (error) {
  if (current && !current.isClosed()) await shot(current, 'failure').catch(() => {})
  throw error
} finally {
  await writeFile(path.join(out, `${engine}-results.json`), JSON.stringify({ engine, version: browser.version(), checks, layouts, errors, realDevices: 0 }, null, 2))
  await browser.close()
}
console.log(JSON.stringify({ engine, checks: checks.length, layouts: layouts.length, errors }))
