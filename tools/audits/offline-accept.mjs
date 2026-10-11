import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve(process.env.SW_QA_OUT ?? 'F:/temp/codex/sigilwright-offline-accept-20261012')
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath: process.env.SW_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const results = []
try {
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ['small-offline', 'dense-offline', 'historical']) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage(), errors = []
    page.on('pageerror', e => errors.push(String(e)))
    await page.goto(`http://127.0.0.1:3214/tests/fixtures/save-startup-performance.html?case=${name}`)
    await page.locator('.ts-go').click({ timeout: 120000 })
    await page.getByRole('button', { name: '收下', exact: true }).waitFor({ timeout: 180000 })
    await page.evaluate(() => {
      const g = window.__sw.game
      const audit = window.offlineAcceptAudit = { counts: {}, calls: [], longtasks: [], before: performance.now(), mana: g.state.res.mana.toString() }
      document.querySelector('.off-gains').closest('.modal').querySelector('.modal-acts button').addEventListener('click', () => {
        audit.acceptedAt = performance.now()
        requestAnimationFrame(() => requestAnimationFrame(() => { audit.presentationMs = performance.now() - audit.acceptedAt }))
      }, { once: true, capture: true })
      for (const method of ['simulate', 'tick', 'analysisFor', 'geometryAnalysis', 'productionShape', 'checkUnlocks', 'flowUnit']) {
        const original = g[method]
        g[method] = function (...args) {
          audit.counts[method] = (audit.counts[method] ?? 0) + 1
          const start = performance.now()
          try { return original.apply(this, args) }
          finally { const ms = performance.now() - start; if (ms > 2) audit.calls.push({ method, ms, at: start, stack: ms > 50 ? new Error().stack : undefined }) }
        }
      }
      new PerformanceObserver(list => { for (const e of list.getEntries()) audit.longtasks.push({ start: e.startTime, ms: e.duration }) }).observe({ type: 'longtask' })
    })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Profiler.enable'); await cdp.send('Profiler.start')
    const started = performance.now()
    await page.getByRole('button', { name: '收下', exact: true }).click({ timeout: 180000 })
    const clickMs = performance.now() - started
    await page.waitForTimeout(2000)
    const { profile } = await cdp.send('Profiler.stop')
    writeFileSync(resolve(out, `${name}.cpuprofile`), JSON.stringify(profile))
    const measured = await page.evaluate(() => {
      const a = window.offlineAcceptAudit
      return { ...a, calls: a.calls.filter(c => c.at >= a.before), designs: window.__sw.game.state.designOrder.length,
        longtasks: a.longtasks.filter(c => c.start >= (a.acceptedAt ?? a.before)),
        nodes: window.__sw.game.state.blueprint.nodes.length, modalOpen: !!document.querySelector('.off-gains'),
        probe: JSON.parse(document.querySelector('[data-testid="startup-probe"]').textContent) }
    })
    assert.equal(measured.modalOpen, false)
    assert.equal(measured.counts.simulate ?? 0, 0, 'Acknowledgement repeated offline simulation')
    assert.deepEqual(errors, [])
    const hot = profile.nodes.filter(n => n.hitCount).sort((a,b) => b.hitCount-a.hitCount).slice(0,15).map(n => ({ name: n.callFrame.functionName, url: n.callFrame.url, samples: n.hitCount }))
    results.push({ name, clickMs, measured, hot, errors })
    writeFileSync(resolve(out, 'results.json'), JSON.stringify(results, null, 2))
    await page.screenshot({ path: resolve(out, `${name}.png`) })
    console.log(JSON.stringify({ name, clickMs, longtasks: measured.longtasks, calls: measured.calls.filter(c=>c.ms>25).map(({stack,...c})=>c), hot: hot.slice(0,5), errors }))
    await context.close()
  }
} finally { await browser.close() }
