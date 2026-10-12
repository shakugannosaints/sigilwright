/** Production App acceptance for visible/selected library analysis demand. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
const [url, input, output] = process.argv.slice(2)
assert.ok(url && input && output, 'Usage: <bundled fixture URL> <save> <output>')
const code = readFileSync(input, 'utf8')
const result = { browser: 'Edge', inputSha256: createHash('sha256').update(code).digest('hex'), errors: [], checks: [] }
const browser = await chromium.launch({ channel: 'msedge', headless: true })
async function open(noObserver = false) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', e => result.errors.push(e.message))
  await page.addInitScript(noObserver => {
    if (noObserver) window.IntersectionObserver = undefined
    window.libraryRequests = []
    window.pngRequests = 0; window.pngReplies = []; window.pngTransports = { bitmap: 0, pixels: 0 }
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options); this.role = options?.name
        if (this.role === 'png') this.addEventListener('message', ({ data }) => window.pngReplies.push({ seq: data.seq, bytes: data.blob?.size, error: data.error }))
      }
      postMessage(data, ...args) {
        if (this.role === 'library') window.libraryRequests.push(data.requests.map(row => row.id))
        if (this.role === 'png') { window.pngRequests++; window.pngTransports[data.bitmap ? 'bitmap' : 'pixels']++ }
        return super.postMessage(data, ...args)
      }
    }
  }, noObserver)
  await page.goto(url); await page.waitForTimeout(1500)
  return page
}
async function load(page, synthetic = false) {
  console.log(JSON.stringify({ load: synthetic ? 'synthetic' : 'player' }))
  await page.evaluate(({ code, synthetic }) => {
    const { runtime, useUI, Game, importSave, R } = window.shellBenchModules
    runtime.stopLoop()
    const original = new Game(importSave(code)), g = synthetic ? new Game() : original
    if (synthetic) {
      g.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
      g.state.ward = 6; g.state.flags['ink.0'] = 1
      const doc = { shapes: [{ id: 's1', seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: .4 } }], nextSeq: 2 }
      const processing = { nextSeq: 3, purpose: 'processing', shapes: [
        { id: 's1', seq: 1, prim: 'circle', p: { cx: -.27, cy: 0, r: .64 } },
        { id: 's2', seq: 2, prim: 'circle', p: { cx: .27, cy: 0, r: .64 } },
      ] }
      for (let i = 0; i < 30; i++) g.createDesign(`Demand ${i}`, i === 29 ? processing : doc)
      window.demandTarget = g.state.designOrder.at(-1)
      const device = original.state.blueprint.nodes.find(n => n.type === 'ink-dyer')
      if (!device) throw new Error('Source save needs an ink-dyer')
      g.state.blueprint.nodes = [{ ...device, x: 0, y: 0, design: undefined }]
      g.state.blueprint.edges = []; g.invalidate()
    }
    for (const f of R.familiars.all()) g.setFamiliarEnabled(f.id, false)
    g.setAutomation({ supply: false, queue: [], target: '' })
    if (!runtime.replaceGame(g)) throw new Error('Save replacement refused')
    window.libraryRequests = []
    useUI.setState(s => ({ view: 'blueprint', modal: null, libraryQuery: { kind: 'all', elements: [], sort: 'saved' },
      settings: { ...s.settings, guide: false, music: 0, sfx: 0, reduceMotion: true, resourceBarCollapsed: false } }))
    window.demandReport = () => {
      const g = runtime.game, cache = window.shellBenchModules.summariesFor(g)
      const list = document.querySelector('.lib-list'), box = list?.getBoundingClientRect()
      const visible = [...document.querySelectorAll('.lib-item[data-design-id]')].filter(row => {
        const r = row.getBoundingClientRect(); return box && r.bottom > box.top - 100 && r.top < box.bottom + 100
      }).map(row => row.dataset.designId)
      return { visible, pendingVisible: visible.filter(id => g.designReady(id) && !cache.current(g, id)),
        ready: g.state.designOrder.filter(id => cache.current(g, id)), missing: cache.pending(g).map(row => row.id),
        selected: g.state.blueprint.nodes.flatMap(n => n.type.startsWith('ink-') && n.design ? [n.design] : []),
        requests: window.libraryRequests, png: { requests: window.pngRequests, replies: window.pngReplies, transports: window.pngTransports },
        rates: Object.fromEntries(Object.entries(g.produce).map(([id, n]) => [id, n.toString()])) }
    }
  }, { code, synthetic })
  if (!synthetic) await page.waitForFunction(() => [...document.querySelectorAll('.res-rate')].length && [...document.querySelectorAll('.res-rate')].every(e => e.textContent !== '…'), {}, { timeout: 60000 })
  await page.waitForFunction(() => window.demandReport().visible.length > 0 && !window.demandReport().pendingVisible.length, {}, { timeout: 60000 })
  await page.waitForTimeout(500)
  console.log(JSON.stringify({ loaded: synthetic ? 'synthetic' : 'player' }))
}
try {
  const player = await open(); await load(player)
  const first = await player.evaluate(() => window.demandReport())
  const allowed = new Set([...first.visible, ...first.selected])
  assert.ok(first.missing.length > 0)
  assert.ok(first.requests.flat().every(id => allowed.has(id)), 'Startup requested an invisible/unselected drawing')
  assert.ok(!first.requests.flat().includes('d387'), 'Dense historical drawing was eagerly scanned')
  first.oracleMatchedRows = await player.evaluate(async () => {
    const { runtime, summariesFor, analysisSnapshot, libraryWorker } = window.shellBenchModules
    const g = runtime.game, cache = summariesFor(g), worker = libraryWorker()
    const requests = g.state.designOrder.filter(id => cache.current(g, id)).map(id => ({ id, key: cache.key(g, id) }))
    let matched = 0
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Ready-summary oracle timeout')), 60000)
        worker.onerror = e => { clearTimeout(timer); reject(new Error(e.message)) }
        worker.onmessage = ({ data }) => {
          if (data.performanceMs !== undefined) return
          if (data.error) { clearTimeout(timer); reject(new Error(data.error)); return }
          for (const row of data.results) {
            if (JSON.stringify(row.analysis) !== JSON.stringify(cache.current(g, row.id))) {
              clearTimeout(timer); reject(new Error('Summary mismatch: ' + row.id)); return
            }
            matched++
          }
          if (data.done) { clearTimeout(timer); resolve() }
        }
        worker.postMessage({ seq: 1, snapshot: analysisSnapshot(g), requests })
      })
      return matched
    } finally { worker.terminate() }
  })
  assert.equal(first.oracleMatchedRows, first.ready.length)
  result.checks.push({ scenario: 'player-visible-startup', ...first })
  await player.close()

  const page = await open(); await load(page, true)
  const initial = await page.evaluate(() => window.demandReport())
  const target = await page.evaluate(() => window.demandTarget)
  assert.ok(initial.missing.length > 15); assert.ok(!initial.ready.includes(target))
  await page.setViewportSize({ width: 1000, height: 600 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px' })
  await page.waitForFunction(() => window.demandReport().visible.length > 0 && !window.demandReport().pendingVisible.length)
  result.checks.push({ scenario: 'larger-font-smaller-viewport', ...await page.evaluate(() => window.demandReport()) })
  await page.locator('.lib-list').evaluate(el => { el.scrollTop = el.scrollHeight })
  await page.waitForFunction(() => window.demandReport().ready.includes(window.demandTarget) && !window.demandReport().pendingVisible.length)
  result.checks.push({ scenario: 'scroll-demand', before: initial, after: await page.evaluate(() => window.demandReport()) })
  await page.evaluate(() => window.shellBenchModules.useUI.getState().setLibraryQuery({ kind: 'processing' }))
  await page.waitForFunction(() => !window.demandReport().missing.length)
  assert.equal(await page.locator('.lib-item').count(), 1)
  assert.equal(await page.locator('.lib-item').getAttribute('data-design-id'), target)
  result.checks.push({ scenario: 'complete-kind-filter', ...await page.evaluate(() => window.demandReport()) })
  await page.close()

  const picker = await open(); await load(picker, true)
  assert.ok((await picker.evaluate(() => window.demandReport())).missing.length > 15)
  await picker.locator('.ink-processing-choice select').focus()
  await picker.waitForFunction(() => !window.demandReport().missing.length)
  const processingId = await picker.evaluate(() => window.demandTarget)
  assert.equal(await picker.locator(`.ink-processing-choice option[value="${processingId}"]`).isEnabled(), true)
  await picker.locator('.ink-processing-choice select').selectOption(processingId)
  assert.equal(await picker.evaluate(() => window.shellBenchModules.runtime.game.state.blueprint.nodes[0].design), processingId)
  result.checks.push({ scenario: 'processing-picker-demand', ...await picker.evaluate(() => window.demandReport()) })
  await picker.close()

  const fallback = await open(true); await load(fallback, true)
  await fallback.waitForFunction(() => !window.demandReport().missing.length)
  result.checks.push({ scenario: 'intersection-observer-unavailable', ...await fallback.evaluate(() => window.demandReport()) })
  await fallback.close()
  assert.deepEqual(result.errors, [])
  result.limits = 'Installed Edge, production App, supplied frozen save and synthetic small drawings. Does not prove Firefox timings or completion of all dense historical drawings.'
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, checks: result.checks.map(row => row.scenario), errors: result.errors }))
} finally { await browser.close() }
