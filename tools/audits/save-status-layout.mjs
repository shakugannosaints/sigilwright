// Real background writes in disposable browser contexts; no player profiles.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'
const base = process.argv[2] ?? 'http://127.0.0.1:3221'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/save-status-layout')
const stable = process.env.EXPECT_STABLE === '1'
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const report = { stable, cases: [], errors: [], checks: [] }
const check = (name, ok) => { assert.ok(ok, name); report.checks.push(name); console.log('PASS ' + name) }
try {
  for (const [width, height, touch, locale, fontScale] of [[390, 844, true, 'zh-CN', 1], [900, 700, false, 'en-US', 1.5], ...(stable ? [[844, 390, true, 'en-US', 1.5], [1440, 900, false, 'zh-CN', 1]] : [])]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' })
    await silenceBrowserContext(context)
    await context.addInitScript(({ locale, fontScale }) => {
      localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ locale, fontScale, guide: false, music: 0, sfx: 0, geometrySound: false, reduceMotion: true }))
      window.saveAudit = { phases: [], frames: [], watching: false, delay: 600, denyJournal: false, denyDB: false }
      const Native = window.Worker
      window.Worker = class extends Native {
        constructor(url, options) { super(url, options); if (!String(url).includes('save.worker')) return; const post = this.postMessage.bind(this); this.postMessage = data => { if (data.patch) setTimeout(() => { if (window.saveAudit.denyDB) this.onmessage?.({ data: { id: data.id, error: 'Fixture database quota' } }); else post(data) }, window.saveAudit.delay); else post(data) } }
      }
      const set = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) { if (window.saveAudit.denyJournal && key.includes('save.journal')) throw new DOMException('Fixture journal quota', 'QuotaExceededError'); return set.call(this, key, value) }
      const transaction = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (...args) { if (window.saveAudit.denyDB && this.name === 'sigilwright.saves.v1' && args[1] === 'readwrite') throw new DOMException('Fixture database denied', 'SecurityError'); return transaction.apply(this, args) }
    }, { locale, fontScale })
    const page = await context.newPage()
    page.on('pageerror', e => report.errors.push(e.message))
    await page.goto(base)
    await page.locator('.ts-go:not(:disabled)').click()
    await page.locator('.studio-stage').waitFor({ timeout: 60000 })
    await page.evaluate(async () => {
      const r = await import('/src/ui/runtime.ts')
      await r.flushSaves()
      window.saveAudit.runtime = r
      r.onSaveStatusChanged(() => window.saveAudit.phases.push({ ...r.saveStatus(), at: performance.now() }))
      const watch = () => {
        if (window.saveAudit.watching) {
          const b = document.querySelector('.app-main').getBoundingClientRect()
          const bar = document.querySelector('.save-health')
          window.saveAudit.frames.push({ phase: r.saveStatus().phase, y: b.y, height: b.height, bar: bar?.getBoundingClientRect().height ?? 0 })
        }
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
    const row = { width, height, touch, locale, fontScale }
    report.cases.push(row)
    const observe = async mode => {
      const entryBefore = stable ? await page.locator('.save-status-button').evaluate(el => el.outerHTML) : null
      await page.evaluate(mode => { const a = window.saveAudit; a.frames = []; a.phases = []; a.watching = true; a.denyJournal = mode === 'database-only'; a.runtime.saveNow() }, mode)
      await page.waitForTimeout(150)
      if (stable) check(`${width}/${locale}/${mode}: no automatic save indicator change`, await page.locator('.save-status-button').evaluate(el => el.outerHTML) === entryBefore)
      await page.waitForTimeout(850)
      const samples = await page.evaluate(() => { window.saveAudit.watching = false; return { frames: window.saveAudit.frames, phases: window.saveAudit.phases } })
      const ys = samples.frames.map(f => f.y), hs = samples.frames.map(f => f.height)
      const result = { ...samples, yShift: Math.max(...ys) - Math.min(...ys), heightShift: Math.max(...hs) - Math.min(...hs) }
      row[mode] = result
      check(`${width}/${locale}/${mode}: save acknowledged`, samples.phases.some(p => p.phase === 'saved'))
      if (stable) check(`${width}/${locale}/${mode}: no automatic saved confirmation`, await page.locator('.save-status-button').evaluate(el => el.outerHTML) === entryBefore && await page.locator('.save-health').count() === 0)
      if (stable) check(`${width}/${locale}/${mode}: no playfield layout shift`, result.yShift < .5 && result.heightShift < .5)
    }
    // Save again for a screenshot while the recovery journal awaits its database.
    await page.evaluate(() => { window.saveAudit.runtime.saveNow() })
    await page.waitForTimeout(100)
    await page.screenshot({ path: path.join(out, `${width}-journal.png`) })
    await page.waitForTimeout(650)
    await observe('journal')
    await observe('database-only')
    if (stable) {
      await page.evaluate(() => { window.saveAudit.denyJournal = false })
      const button = page.locator('.save-status-button')
      check(`${width}: stable save entry remains visible`, await button.isVisible())
      await button.click()
      await page.locator('.save-status-details').waitFor()
      check(`${width}: detailed confirmation remains accessible`, (await page.locator('.save-status-details').innerText()).length > 0)
      await page.evaluate(async () => { const { useUI } = await import('/src/ui/store.ts'); useUI.getState().setModal(null) })
      // Both durable routes denied: the real save failure must remain prominent.
      await page.evaluate(() => { const a = window.saveAudit; a.denyJournal = a.denyDB = true; a.runtime.saveNow() })
      await page.locator('.save-health.warn').waitFor()
      check(`${width}: genuine storage failure remains visible`, await page.locator('.save-health.warn button').count() >= 2)
      await page.screenshot({ path: path.join(out, `${width}-error.png`) })
    }
    await context.close()
  }
  check('no unhandled browser errors', report.errors.length === 0)
} finally {
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await browser.close()
}
