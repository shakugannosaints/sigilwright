// In-memory fixture, isolated browser storage: node tools/audits/wheel-navigation.mjs <Vite URL> <output directory>
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const base = process.argv[2] ?? 'http://127.0.0.1:3215'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/wheel-navigation')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const results = [], errors = []
page.on('pageerror', e => errors.push(e.message))
const check = (label, ok, detail) => { results.push({ label, ok, detail }); if (!ok) throw new Error(`${label}: ${JSON.stringify(detail)}`) }
const settle = async () => { await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))) }); await page.waitForTimeout(100) }
const reading = () => page.evaluate(() => window.__wheelAudit.ui.getState().settings.readingZoom)
const prefs = async patch => { await page.evaluate(patch => window.__wheelAudit.ui.getState().setSettings(patch), patch); await settle() }
async function view(value) {
  await page.evaluate(value => window.__wheelAudit.ui.getState().setView(value), value)
  await page.waitForSelector(`.app-root.view-${value}`)
  if (value === 'title') await page.waitForFunction(() => ['.title-screen .entry-word', '.entry-menu'].every(selector => {
    const el = document.querySelector(selector)
    return el && Number(getComputedStyle(el).opacity) > .99
  }))
  await settle()
}
async function wheel(selector, delta = -160, key = 'Control', x = .5, y = .5) {
  const target = page.locator(selector).first()
  await target.scrollIntoViewIfNeeded()
  const rect = await target.boundingBox()
  if (!rect) throw new Error(`Missing ${selector}`)
  await page.mouse.move(rect.x + Math.max(8, Math.min(rect.width - 8, rect.width * x)), rect.y + Math.max(8, Math.min(rect.height - 8, rect.height * y)))
  if (key) await page.keyboard.down(key)
  try { await page.mouse.wheel(0, delta) } finally { if (key) await page.keyboard.up(key) }
  await settle()
}
const rect = selector => page.locator(selector).first().evaluate(el => {
  const b = el.getBoundingClientRect(), p = el.parentElement.getBoundingClientRect()
  return { x: b.x, y: b.y, w: b.width, h: b.height, parentW: p.width, parentH: p.height,
    width: innerWidth, height: innerHeight, clientW: el.clientWidth, scrollW: el.scrollWidth, zoom: getComputedStyle(el).zoom }
})
async function scrollBottom(selector, label) {
  const value = await page.locator(selector).first().evaluate(el => {
    el.scrollTop = el.scrollHeight
    return { top: el.scrollTop, height: el.clientHeight, content: el.scrollHeight }
  })
  check(label, value.height > 30 && Math.abs(value.top + value.height - value.content) <= 2, value)
}

try {
  await page.goto(`${base}/tests/fixtures/wheel-navigation.html`)
  await page.waitForSelector('[data-guide="nav-library"]')
  const baseline = await page.evaluate(() => ({ dpr: devicePixelRatio, scale: visualViewport.scale }))
  await page.locator('[data-guide="nav-library"]').click()
  await page.locator('.wiki-reader').waitFor()
  await settle()
  check('library is a peer of Codex', await page.locator('.app-root.view-library').count() === 1 && await page.locator('.cx-tabs').count() === 0)
  await wheel('.wiki-reader')
  check('library enlarges the article', (await reading())['page.library'] > 1 && Number((await rect('.wiki-article')).zoom) > 1)
  const articleSize = (await reading())['page.library']
  await wheel('.wiki-catalog', -160, 'Control', .5, .2)
  check('catalog reading size is separate from the article', (await reading())['panel.library.catalog'] > 1 && (await reading())['page.library'] === articleSize)
  await page.locator('.wiki-reader').evaluate(el => el.scrollTop = 0)
  await wheel('.wiki-reader', 400, null)
  check('plain wheel scrolls the article', await page.locator('.wiki-reader').evaluate(el => el.scrollTop > 100))
  await page.keyboard.press('Control+f')
  await page.locator('.page-search input').fill('间距')
  await settle()
  check('library owns its full-text search', await page.locator('.page-search-result').count() > 0)
  await wheel('.page-search')
  let searchBounds = await rect('.page-search')
  check('full-text search enlarges within the viewport', (await reading()).dialog > 1 && searchBounds.y + searchBounds.h <= searchBounds.height, searchBounds)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__wheelAudit.openWiki({ id: 'console-reference' }))
  await page.waitForSelector('#calculation-console-reference')
  await page.locator('#calculation-console-reference .wiki-example-reveal>summary').first().click()
  const code = page.locator('.wiki-code pre').first()
  await code.scrollIntoViewIfNeeded()
  await code.evaluate(el => { el.style.maxWidth = '240px'; el.scrollLeft = 0 })
  await wheel('.wiki-code pre', 160, 'Shift')
  check('Shift-wheel scrolls code horizontally', await code.evaluate(el => el.scrollLeft > 0))
  await view('codex')
  check('Codex no longer has a nested library tab', !/大书库|计算方法/.test(await page.locator('.cx-tabs').innerText()))

  for (const [name, hit, selector, attribute, x] of [
    ['codex', '.cx-research-canvas', '.cx-research-canvas .pan-content', 'style', .2],
    ['blueprint', '.react-flow__pane', '.react-flow__viewport', 'style', .5],
    ['studio', '.studio-canvas', '.studio-canvas svg g[transform]', 'transform', .5],
    ['ley', '.ley-svg', '.ley-svg', 'viewBox', .3],
    ['stars', '.st-svg', '.st-svg', 'viewBox', .3],
  ]) {
    await view(name)
    const before = await page.locator(selector).first().getAttribute(attribute), sizes = JSON.stringify(await reading())
    await wheel(hit, -160, 'Control', x)
    const after = await page.locator(selector).first().getAttribute(attribute)
    check(`${name}: Ctrl-wheel changes only the canvas`, before !== after && JSON.stringify(await reading()) === sizes, { before, after })
    const panels = page.locator('.side-panel-content[data-reading-zoom]:visible')
    for (let i = 0; i < await panels.count(); i++) {
      const id = await panels.nth(i).getAttribute('data-reading-zoom'), sel = `[data-reading-zoom="${id}"]`
      await wheel(sel, -160, 'Control', .7, .3)
      const b = await rect(sel)
      check(`${id}: content enlarges without shrinking the panel`, (await reading())[id] > 1 && Math.abs(b.w - b.parentW) < 2, b)
    }
    if (name === 'studio') {
      const beforeRail = await rect('.studio-tools'), preferences = JSON.stringify(await reading())
      await wheel('.studio-tools')
      const afterRail = await rect('.studio-tools')
      check('drawing controls keep their size while Ctrl-wheel is suppressed', preferences === JSON.stringify(await reading()) && Math.abs(beforeRail.w - afterRail.w) < 1, { beforeRail, afterRail })
    }
  }
  await wheel('.st-panels .reforge', -160)
  check('star reset cards have their own reading size', (await reading())['panel.stars.resets'] > 1)
  await view('album')
  const initial = await rect('.al-grid')
  await wheel('.al-grid', -160, 'Control', .2, .2)
  const enlarged = await rect('.al-grid')
  check('album cards resize in a fixed scroll viewport', (await reading())['page.album'] > 1 && Math.abs(initial.h - enlarged.h) < 2, { initial, enlarged })
  await page.locator('.al-slot.work').click()
  await page.locator('.al-art-open').click()
  const artBefore = await page.locator('.al-art-large .pan-content').getAttribute('style')
  await wheel('.al-art-large')
  check('full artwork has its own canvas camera', artBefore !== await page.locator('.al-art-large .pan-content').getAttribute('style'))
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.__wheelAudit.ui.getState().setModal({ kind: 'settings' }))
  await wheel('.modal-body', -3000, 'Control', .5, .2)
  let bounds = await rect('.modal')
  check('dialog zoom is bounded and stays in the viewport', (await reading()).dialog === 1.75 && bounds.w <= bounds.width && bounds.h <= bounds.height - 24, bounds)
  await scrollBottom('.modal-body', 'enlarged dialog scrolls to its last row')
  const fontsBeforeReset = await page.evaluate(() => {
    const { fontScale, uiScale } = window.__wheelAudit.ui.getState().settings
    return { fontScale, uiScale }
  })
  await page.getByRole('button', { name: '重置阅读区域大小', exact: true }).click()
  check('reading reset preserves font and interface preferences', Object.keys(await reading()).length === 0 && await page.evaluate(before => {
    const { fontScale, uiScale } = window.__wheelAudit.ui.getState().settings
    return fontScale === before.fontScale && uiScale === before.uiScale
  }, fontsBeforeReset))
  await page.keyboard.press('Escape')
  await view('title')
  await wheel('.title-screen .entry-layout')
  check('home content resizes independently', (await reading())['page.title'] > 1)
  await view('library')
  await wheel('.topbar', -160)
  check('Ctrl-wheel on chrome suppresses browser zoom', JSON.stringify(await page.evaluate(() => ({ dpr: devicePixelRatio, scale: visualViewport.scale }))) === JSON.stringify(baseline))
  await page.evaluate(() => {
    const tips = window.__wheelAudit.tips
    tips.getState().show('固定说明：完整内容可以滚动查看。'.repeat(80), 900, 300)
    tips.getState().pin(tips.getState().active.id, 900, 300)
  })
  await wheel('.tip-pinned .tip-content', -3000)
  let tipBounds = await rect('.tip-pinned')
  check('pinned explanations resize and stay within the viewport', (await reading()).dialog === 1.75 && tipBounds.y >= 0 && tipBounds.y + tipBounds.h <= tipBounds.height, tipBounds)
  await scrollBottom('.tip-pinned .tip-content', 'pinned explanations reach their final line')
  await page.evaluate(() => window.__wheelAudit.tips.getState().clear())
  const savedSizes = await reading()
  await page.reload()
  await page.waitForSelector('[data-guide="nav-library"]')
  check('reading sizes survive refresh', JSON.stringify(await reading()) === JSON.stringify(savedSizes))

  // Large type and content zoom must still reflow inside short desktop windows and phone drawers.
  for (const [label, width, height, layout, locale, fontScale, uiScale] of [
    ['short-desktop', 1200, 540, 'desktop', 'zh-CN', 1.5, 1.25],
    ['phone', 390, 750, 'mobile', 'en-US', 1.5, 1.25],
  ]) {
    await page.setViewportSize({ width, height })
    await prefs({ layout, locale, fontScale, uiScale, readingZoom: { 'page.library': 1.75, 'page.title': 1.75, 'page.album': 1.75,
      'panel.codex.right': 1.75, 'sheet.codex': 1.75, 'panel.stars.resets': 1.75, dialog: 1.75 } })
    await view('library')
    bounds = await rect('.wiki-reader')
    check(`${label}: library fits the viewport`, bounds.x >= -1 && bounds.x + bounds.w <= width + 1 && bounds.scrollW <= bounds.clientW + 2, bounds)
    await scrollBottom('.wiki-reader', `${label}: enlarged article reaches its end`)
    await page.screenshot({ path: resolve(output, `${label}-library.png`) })
    await page.keyboard.press('Control+f')
    await page.locator('.page-search input').fill(locale === 'en-US' ? 'ink' : '原墨')
    await settle()
    searchBounds = await rect('.page-search')
    check(`${label}: enlarged search stays below the header and within the viewport`, searchBounds.y > 0 && searchBounds.y + searchBounds.h <= height, searchBounds)
    await page.keyboard.press('Escape')
    if (layout === 'mobile') {
      await view('stars'); await view('library')
      const nav = await rect('.m-nav [data-guide="nav-library"]')
      check('phone navigation keeps the active library entry visible', nav.x >= -1 && nav.x + nav.w <= width + 1, nav)
    }
    await view('codex')
    if (layout === 'mobile') { await page.evaluate(() => window.__wheelAudit.sheets.getState().set('codex', 'main')); await settle() }
    const panel = layout === 'mobile' ? '.m-sheet.open .m-sheet-body' : '[data-reading-zoom="panel.codex.right"]'
    bounds = await rect(panel)
    check(`${label}: panel keeps its available width`, Math.abs(bounds.w - bounds.parentW) < 3, bounds)
    await page.screenshot({ path: resolve(output, `${label}-panel.png`) })
    await view('stars')
    await page.locator('.st-panels .reforge').first().scrollIntoViewIfNeeded()
    bounds = await rect('.st-panels .reforge')
    check(`${label}: reset card fits the width`, bounds.w <= width && bounds.scrollW <= bounds.clientW + 2, bounds)
    await scrollBottom('.view.stars', `${label}: all reset controls remain reachable`)
    await page.screenshot({ path: resolve(output, `${label}-stars.png`) })
    await view('title')
    await page.screenshot({ path: resolve(output, `${label}-home.png`) })
    bounds = await rect('.title-screen')
    if (bounds.scrollW > bounds.clientW + 2) bounds.overflow = await page.locator('.title-screen').evaluate(el => [...el.querySelectorAll('*')].filter(child => {
      const r = child.getBoundingClientRect(), p = child.parentElement.getBoundingClientRect()
      return r.width > p.width + 2 || child.scrollWidth > child.clientWidth + 2
    }).slice(0, 15).map(child => ({ class: child.className, width: child.clientWidth, scroll: child.scrollWidth })))
    check(`${label}: home content reflows within its reading viewport`, bounds.scrollW <= bounds.clientW + 2, bounds)
    if (layout === 'mobile') {
      const lines = await page.locator('.ts-go').evaluate(el => {
        const text = [...el.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())
        const range = document.createRange(); range.selectNodeContents(text)
        return range.getClientRects().length
      })
      check('phone: enlarged Continue label stays on one line', lines === 1, lines)
    }
    await scrollBottom('.title-screen', `${label}: home reaches its footer`)
  }
  await view('library')
  await wheel('.wiki-reader', 8000)
  check('reading zoom has a usable lower bound', (await reading())['page.library'] === .75)
  check('no browser runtime errors', errors.length === 0, errors)
} finally {
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ results, errors }, null, 2))
  console.log(JSON.stringify({ checks: results.length, failures: results.filter(r => !r.ok), errors }))
  await browser.close()
}
