// Layout matrix: viewports × UI scales × saves × views. Asserts that every key
// control is fully on screen and unobstructed, no internal i18n key leaks into
// visible text, and every button has an accessible name.
// Usage: LAYOUT_SAVES="early:/tmp/a.txt,late:/tmp/b.txt" node scripts/layout_check.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { assertLayoutCoverage, launchLayoutBrowser, layoutCheckOptions } from './layout-check-options.mjs'
import { silenceBrowserContext } from './browser-test-audio.mjs'
const URL = process.env.PROBE_URL ?? 'http://127.0.0.1:3000/'
const options = layoutCheckOptions()
const OUT = options.out
const VIEWPORTS = options.viewports
const SCALES = options.scales
const SAVES = options.saves.map(({ name, path }) => {
  const save = readFileSync(path, 'utf8').trim()
  if (!save) throw new Error(`LAYOUT_SAVES file is empty: ${path}`)
  return { name, save }
})
mkdirSync(OUT, { recursive: true })
const VIEWS = ['studio', 'blueprint', 'codex', 'stars', 'ley', 'album', 'library']
const { chromium } = await import('playwright')
const browser = await launchLayoutBrowser(chromium)
const failures = []
let checks = 0
try {
for (const { name, save } of SAVES) for (const [w, h] of VIEWPORTS) for (const scale of SCALES) {
  const touch = w < 1024
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch })
  await silenceBrowserContext(context)
  const page = await context.newPage()
  await page.addInitScript(([s, sc]) => {
    if (sessionStorage.getItem('lc')) return
    localStorage.clear()
    localStorage.setItem('sigilwright.save.v1', s)
    localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ uiScale: sc, music: 0, sfx: 0 }))
    sessionStorage.setItem('lc', '1')
  }, [save, scale])
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  await page.waitForFunction(() => {
    const button = document.querySelector('.title-screen button.primary, .title button.primary')
    return !button || !button.disabled
  }, null, { timeout: 10000 })
  const cont = page.locator('.title-screen button.primary, .title button.primary').first()
  if (await cont.count()) { await cont.click(); await page.waitForTimeout(700) }
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(120) }
  const offline = page.locator('.modal-back').filter({ hasText: '离线期间' })
  if (await offline.count()) {
    const close = offline.locator('button[aria-label="关闭"]')
    if (await close.count()) await close.click()
    await offline.waitFor({ state: 'detached' })
  }
  for (const view of VIEWS) {
    const tab = page.locator(`[data-guide="nav-${view}"]`)
    if (!(await tab.count())) continue
    await tab.click()
    await page.waitForTimeout(500)
    const res = await page.evaluate(() => {
      const W = innerWidth, H = innerHeight
      const bad = []
      const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
      const inside = (r, m = 0) => r.left >= -m && r.top >= -m && r.right <= W + m && r.bottom <= H + m
      const key = el => el.getAttribute('data-tool') ?? el.getAttribute('data-guide') ?? el.className.toString().slice(0, 40)
      const controls = [...document.querySelectorAll('[data-tool], .tb-tab, .tb-right button, .tb-more, [data-guide="save"]')].filter(vis)
      for (const el of controls) {
        const r = el.getBoundingClientRect()
        if (!inside(r, 0.5)) { bad.push(`offscreen ${key(el)} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`); continue }
        // obstruction: the control's centre must hit the control itself (or its content)
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        if (hit && !el.contains(hit) && !hit.contains(el)) bad.push(`covered ${key(el)} by ${hit.className.toString().slice(0, 40)}`)
      }
      // top bar zones must not overlap
      const z = sel => document.querySelector(sel)?.getBoundingClientRect()
      const nav = z('.tb-nav'), right = z('.tb-right')
      const items = [...document.querySelectorAll('.tb-res > *')].filter(vis).map(e => e.getBoundingClientRect())
      const ov = (a, b) => a && b && a.left < b.right - 0.5 && b.left < a.right - 0.5
      for (const it of items) { if (ov(it, nav)) bad.push('topbar res∩nav'); if (ov(it, right)) bad.push('topbar res∩right') }
      // internal i18n keys in visible text
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      const keyRe = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+){1,}$/
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const s = n.textContent.trim()
        if (s.length > 3 && keyRe.test(s) && !/^\d/.test(s) && n.parentElement && vis(n.parentElement)) bad.push(`key-leak "${s}"`)
      }
      // accessible names
      for (const b of [...document.querySelectorAll('button')].filter(vis)) {
        const name = (b.getAttribute('aria-label') ?? '').trim() || b.textContent.trim() || (b.getAttribute('title') ?? '').trim()
        if (!name) bad.push(`unnamed button ${b.className.toString().slice(0, 50)} in ${b.parentElement?.className.toString().slice(0, 30)}`)
      }
      return [...new Set(bad)]
    })
    checks++
    if (process.env.LAYOUT_SHOT) await page.screenshot({ path: `${OUT}/shot-${name}-${w}x${h}-${scale}-${view}.png` })
    if (res.length) {
      const tag = `${name}-${w}x${h}-${scale}-${view}`
      failures.push({ tag, res })
      await page.screenshot({ path: `${OUT}/${tag}.png` })
    }
  }
  await context.close()
}
} finally {
  await browser.close()
}
assertLayoutCoverage(checks)
writeFileSync(`${OUT}/report.json`, JSON.stringify(failures, null, 1))
console.log(`checks ${checks}, failing ${failures.length}`)
for (const f of failures.slice(0, 40)) console.log(f.tag, '\n   ' + f.res.slice(0, 8).join('\n   '))
process.exitCode = failures.length ? 1 : 0
