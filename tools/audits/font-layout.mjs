// Run against a local Vite server; this fixture never reads or writes real saves.
// node tools/audits/font-layout.mjs http://127.0.0.1:4205 F:/temp/codex/font-layout
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const base = process.argv[2] ?? 'http://127.0.0.1:4205'
const output = resolve(process.argv[3] ?? 'F:/temp/codex/font-layout')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.FONT_LAYOUT_BROWSER ?? 'msedge', headless: true })
const page = await browser.newPage()
const errors = [], reports = []
page.on('pageerror', e => errors.push(e.message))

async function configure(settings) {
  await page.evaluate(async settings => {
    const { useUI } = await import('/src/ui/store.ts')
    useUI.getState().setSettings(settings)
  }, settings)
  await page.waitForTimeout(240)
}

async function inspect(label) {
  const issues = await page.evaluate(() => {
    const issues = [], epsilon = 2
    const rect = e => e.getBoundingClientRect()
    const inside = (child, parent, label) => {
      const a = rect(child), b = rect(parent)
      if (a.width && (a.left < b.left - epsilon || a.right > b.right + epsilon)) issues.push(label)
    }
    const header = document.querySelector('.topbar'), strip = document.querySelector('.resource-list')
    if (rect(header).right > innerWidth + epsilon) issues.push('header outside viewport')
    for (const item of header.querySelectorAll(':scope > .tb-brand, :scope > .tb-nav, :scope > .tb-right')) inside(item, header, item.className)
    if (getComputedStyle(strip).overflowX !== 'auto') for (const item of strip.children) inside(item, strip, 'resource outside strip')
    const siblings = elements => {
      for (let i = 1; i < elements.length; i++) {
        const a = rect(elements[i - 1]), b = rect(elements[i])
        if (a.width && b.width && a.top < b.bottom - epsilon && b.top < a.bottom - epsilon && a.right > b.left + epsilon) issues.push('overlapping columns: ' + elements[i].parentElement.className)
      }
    }
    siblings([...strip.children])
    siblings([...header.querySelectorAll(':scope > .tb-brand, :scope > .tb-nav, :scope > .tb-right')])
    if (document.querySelector('.tb-more-pop')) issues.push('obsolete hidden-resource menu')
    for (const panel of document.querySelectorAll('.side-panel-shell')) {
      const r = rect(panel)
      if (r.left < -epsilon || r.right > innerWidth + epsilon || r.top < -epsilon || r.bottom > innerHeight + epsilon) issues.push('sidebar outside viewport')
    }
    for (const row of document.querySelectorAll('.cx-costs-row')) siblings([...row.children])
    for (const row of document.querySelectorAll('.bpn-out')) {
      siblings([...row.children].filter(e => !e.classList.contains('react-flow__handle')))
    }
    for (const slot of document.querySelectorAll('.al-slot')) {
      const panel = document.querySelector('.al-panel')
      if (!document.documentElement.classList.contains('is-mobile') && panel && rect(slot).right > rect(panel).left + epsilon) issues.push('album card under sidebar')
      for (const child of slot.children) {
        if (child.classList.contains('al-no')) continue
        inside(child, slot, 'album content outside card horizontally')
        const a = rect(child), b = rect(slot)
        if (a.height && (a.top < b.top - epsilon || a.bottom > b.bottom + epsilon)) issues.push('album content outside card')
      }
    }
    for (const modal of document.querySelectorAll('.modal')) {
      const r = rect(modal)
      if (r.left < -epsilon || r.right > innerWidth + epsilon || r.top < -epsilon || r.bottom > innerHeight + epsilon) issues.push('modal outside viewport')
    }
    return [...new Set(issues)]
  })
  reports.push({ label, issues })
  if (issues.length) console.log(label, issues)
}

try {
  for (const [width, height, zoom] of [[1920, 1080, 1], [1600, 900, 1], [1280, 720, 1], [1024, 640, 1.25], [900, 640, 1.5], [390, 844, 1], [390, 844, 1.5], [320, 568, 1]]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${base}/tests/fixtures/font-size.html`)
    await page.waitForSelector('.topbar')
    await page.evaluate(async () => {
      const { game } = await import('/src/ui/runtime.ts')
      game.state.run.manaTotal = game.state.res.mana.mul(1e80)
      game.invalidate()
    })
    for (const fontScale of [1, 1.15, 1.3, 1.5]) {
      await configure({ fontScale, uiScale: zoom, numberFormat: 'scientific' })
      await inspect(`${width}/${zoom}/${fontScale}/header`)
    }
    for (const locale of ['zh-CN', 'en-US']) {
      await configure({ locale })
      await page.evaluate(async () => {
        const { game } = await import('/src/ui/runtime.ts')
        const { newSpeedrun } = await import('/src/core/economy/speedrun.ts')
        game.state.speedrun = newSpeedrun()
        game.invalidate()
      })
      for (const view of ['blueprint', 'studio', 'codex', 'stars', 'ley', 'album']) {
        await page.evaluate(async view => {
          const { useUI } = await import('/src/ui/store.ts')
          const { game } = await import('/src/ui/runtime.ts')
          game.state.ward = view === 'stars' ? 5 : 6
          game.invalidate()
          useUI.getState().setView(view)
          if (view === 'codex') useUI.getState().focusCodex('r.d.circum')
        }, view)
        await page.waitForTimeout(240)
        await inspect(`${width}/${zoom}/1.5/${locale}/${view}`)
        if ((width === 1600 || width === 390) && locale === 'zh-CN' && (view === 'blueprint' || view === 'album')) await page.screenshot({ path: resolve(output, `${view}-${width}.png`) })
      }
    }
    await page.evaluate(async () => { const { useUI } = await import('/src/ui/store.ts'); useUI.getState().setModal({ kind: 'settings' }) })
    await page.waitForSelector('.modal')
    await page.waitForTimeout(300)
    await inspect(`${width}/${zoom}/settings`)
    if (width === 1600 || width === 390) await page.screenshot({ path: resolve(output, `settings-${width}.png`) })
  }
} finally {
  await browser.close()
  writeFileSync(resolve(output, 'report.json'), JSON.stringify({ reports, errors }, null, 2))
}
const failed = reports.filter(r => r.issues.length)
console.log(`${reports.length} scenarios; ${failed.length} layout failures; ${errors.length} page errors`)
if (failed.length || errors.length) process.exitCode = 1
