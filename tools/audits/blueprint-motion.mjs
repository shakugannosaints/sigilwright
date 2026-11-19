// Run against the dev server. The fixture keeps player saves isolated.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:4205'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'no-preference' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${base}/tests/fixtures/font-size.html`)
  const nav = view => page.locator(`[data-guide="nav-${view}"]:visible`)
  const settings = value => page.evaluate(async value => {
    (await import('/src/ui/store.ts')).useUI.getState().setSettings(value)
  }, value)
  await nav('blueprint').waitFor()
  await settings({ layout: 'desktop', reduceMotion: false, guide: false, panels: {} })
  await nav('blueprint').click()
  await page.locator('.lib-item').first().waitFor()
  const panel = side => page.locator(`[data-panel="blueprint.${side}"]`)

  const visibleNodes = () => page.waitForFunction(() => {
    const area = document.querySelector('.bp-workarea').getBoundingClientRect()
    const nodes = [...document.querySelectorAll('.react-flow__node')]
    return nodes.length > 0 && nodes.every(node => {
      const r = node.getBoundingClientRect()
      return r.width > 0 && r.left >= area.left && r.right <= area.right && r.top >= area.top && r.bottom <= area.bottom
    })
  })
  await visibleNodes()
  const entry = page.locator('.lib-item').first()
  const nodeCount = await page.locator('.react-flow__node').count()
  await entry.hover()
  await entry.locator('.lib-acts button').first().click()
  await page.waitForFunction(n => document.querySelectorAll('.react-flow__node').length === n + 1, nodeCount)
  await visibleNodes()
  // Set a player-chosen zoom and pan before touching either dock.
  await page.locator('.react-flow__controls-zoomout').click()
  await page.mouse.move(870, 260)
  await page.mouse.down({ button: 'middle' })
  await page.mouse.move(935, 295, { steps: 5 })
  await page.mouse.up({ button: 'middle' })
  for (const side of ['left', 'right']) {
    const sample = await panel(side).evaluate(async (shell, side) => {
      const flow = document.querySelector('.react-flow')
      const area = document.querySelector('.bp-workarea')
      const node = flow.querySelector('.react-flow__node')
      const camera = flow.querySelector('.react-flow__viewport')
      const body = shell.querySelector('.side-panel-content')
      const toggle = shell.querySelector('.side-panel-toggle')
      const bounds = () => {
        const rect = shell.getBoundingClientRect(), exposed = area.getBoundingClientRect()
        const canvas = flow.getBoundingClientRect(), point = node.getBoundingClientRect()
        return { width: rect.width, row: body.firstElementChild.getBoundingClientRect().width,
          graph: [canvas.x, canvas.y, canvas.width, canvas.height, point.x, point.y, camera.style.transform],
          gap: side === 'left' ? exposed.left - rect.right : rect.left - exposed.right }
      }
      const open = bounds()
      toggle.focus()
      toggle.click()
      await Promise.resolve()
      // Sample the same instant on both edges, independently of the machine's frame rate.
      const slide = shell.getAnimations().find(a => a.transitionProperty === 'width')
      const tracks = [slide, ...flow.getAnimations(), ...area.getAnimations(), ...body.getAnimations()]
      for (const track of tracks) { track.pause(); track.currentTime = slide.effect.getTiming().duration / 3 }
      const midway = bounds()
      const inaccessible = body.inert && toggle.getAttribute('aria-expanded') === 'false'
      for (const track of tracks) track.play()
      toggle.click()
      await Promise.resolve()
      const reversed = bounds()
      await Promise.all(shell.getAnimations().map(a => a.finished))
      const end = bounds()
      toggle.click()
      await Promise.resolve()
      await Promise.all(shell.getAnimations().map(a => a.finished))
      const closed = bounds()
      toggle.click()
      await Promise.resolve()
      await Promise.all(shell.getAnimations().map(a => a.finished))
      return { open, midway, reversed, end, closed, reopened: bounds(), inaccessible, focused: document.activeElement === toggle }
    }, side)
    assert.ok(sample.midway.width > 26 && sample.midway.width < sample.open.width, side)
    assert.ok(Math.abs(sample.open.gap - sample.midway.gap) < 1, `${side} canvas edge`)
    assert.equal(sample.midway.row, sample.open.row)
    assert.ok(Math.abs(sample.reversed.width - sample.midway.width) < 1, `${side} reversal`)
    assert.equal(sample.closed.width, 26)
    for (const phase of ['midway', 'reversed', 'closed', 'reopened']) {
      assert.deepEqual(sample[phase].graph, sample.open.graph, `${side} moved the graph during ${phase}`)
    }
    assert.deepEqual(sample.end, sample.open)
    assert.ok(sample.inaccessible && sample.focused)
  }
  await page.locator('.react-flow__controls-fitview').click()
  await visibleNodes()

  // A layout change may unmount the captured handle during a live resize.
  const left = panel('left')
  const start = await left.boundingBox()
  const grip = await left.locator('[role=separator]').boundingBox()
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 20)
  await page.mouse.down()
  await page.mouse.move(grip.x + grip.width / 2 + 40, grip.y + 20)
  assert.equal((await left.boundingBox()).width, start.width + 40)
  await settings({ layout: 'mobile' })
  await page.locator('.m-sheet[data-sheet="bp"]').waitFor()
  await page.mouse.up()
  await settings({ layout: 'desktop' })
  await left.waitFor()
  assert.equal((await left.boundingBox()).width, start.width)
  assert.equal(await page.locator('[data-panel-resizing]').count(), 0)

  for (const preference of ['game', 'system']) {
    await settings({ reduceMotion: preference === 'game' })
    await page.emulateMedia({ reducedMotion: preference === 'system' ? 'reduce' : 'no-preference' })
    await left.locator('.side-panel-toggle').press('Space')
    assert.equal(await left.evaluate(el => el.getBoundingClientRect().width), 26)
    assert.equal(await left.evaluate(el => el.getAnimations().length), 0)
    await left.locator('.side-panel-toggle').press('Enter')
    await nav('library').click()
    assert.equal(await page.locator('.library-view').evaluate(el => getComputedStyle(el).animationName), 'none')
    await nav('blueprint').click()
  }

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await nav('studio').click()
  assert.equal(await page.locator('.view.studio').evaluate(el => getComputedStyle(el).animationName), 'workspace-in')
  assert.equal(await nav('studio').evaluate(el => getComputedStyle(el, '::after').animationName), 'nav-ink-in')
  await nav('blueprint').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await settings({ layout: 'mobile' })
  const sheet = page.locator('.m-sheet[data-sheet="bp"]')
  const libraryTab = sheet.locator('[data-guide="sheet-library"]')
  const upgradeTab = sheet.locator('[data-guide="sheet-upgrades"]')
  const size = () => sheet.evaluate(el => el.getBoundingClientRect().height)
  const closed = await size()
  const midway = await libraryTab.evaluate(async tab => {
    tab.click()
    await Promise.resolve()
    const drawer = tab.closest('.m-sheet')
    const slide = drawer.getAnimations().find(a => a.transitionProperty === 'height')
    slide.pause()
    slide.currentTime = slide.effect.getTiming().duration / 3
    const height = drawer.getBoundingClientRect().height
    slide.play()
    await slide.finished
    return height
  })
  const libraryHeight = await size()
  assert.ok(closed < midway && midway < libraryHeight)
  await upgradeTab.click()
  assert.equal(await sheet.locator('#sheet-bp-upgrades').getAttribute('hidden'), null)
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  assert.ok(libraryHeight > await size() && await size() > closed)
  await upgradeTab.click()
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  assert.equal(await size(), closed)

  // A fresh save has a condenser below a first-drawing prompt.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await settings({ layout: 'desktop', reduceMotion: true, guide: false, panels: {} })
  await page.evaluate(async () => {
    const { replaceGame } = await import('/src/ui/runtime.ts')
    const { Game } = await import('/src/core/economy/game.ts')
    const { useUI } = await import('/src/ui/store.ts')
    replaceGame(new Game())
    useUI.getState().setView('blueprint')
  })
  await page.locator('.bp-empty').waitFor()
  // One condenser fits at maximum fit zoom. Its unmeasured first frame is at 1:1.
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector('.react-flow__viewport')).transform).a > 1.14)
  await visibleNodes()
  const emptyLayout = () => page.evaluate(() => ['.bp-empty-title', '.react-flow__node'].map(selector => {
    const { x, y, bottom } = document.querySelector(selector).getBoundingClientRect()
    return { x, y, bottom }
  }))
  const initial = await emptyLayout()
  assert.ok(initial[0].bottom < initial[1].y)
  for (const side of ['left', 'right', 'left', 'right']) {
    await panel(side).locator('.side-panel-toggle').click()
    assert.deepEqual(await emptyLayout(), initial, 'the prompt and condenser should stay in place')
  }
  // At a large text scale the prompt wraps when space is tight; the camera must stay put.
  await page.setViewportSize({ width: 900, height: 640 })
  await settings({ uiScale: 1.5, fontScale: 1.5, panels: {
    'blueprint.left': { width: 440, collapsed: false }, 'blueprint.right': { width: 480, collapsed: false },
  } })
  await page.locator('.react-flow__controls-fitview').click()
  await page.waitForTimeout(350) // The explicit fit has a 300 ms pan and zoom.
  await visibleNodes()
  const [, narrowNode] = await emptyLayout()
  for (const side of ['left', 'right', 'left', 'right']) {
    await panel(side).locator('.side-panel-toggle').click()
    assert.deepEqual((await emptyLayout())[1], narrowNode, 'wrapping the prompt moved the condenser')
  }
  assert.deepEqual(errors, [])
  console.log('PASS fixed camera and nodes, empty state, placement and fit, dock reversal, keyboard focus, reduced motion and mobile drawer')
} finally {
  await browser.close()
}
