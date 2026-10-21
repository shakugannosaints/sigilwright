import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const origin = process.argv[2] ?? 'http://127.0.0.1:5188'
const out = resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-amplifier-startup')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const reports = []
  for (const kind of ['circle', 'arc', 'pending-save', 'paused']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    await page.addInitScript(() => {
      window.probeWorkers = []
      const Native = window.Worker
      window.Worker = class extends Native {
        constructor(url, options) { super(url, options); this.role = options?.name }
        postMessage(message, options) {
          window.probeWorkers.push({ role: this.role, shapes: message.doc?.shapes?.length,
            geometrySeed: !!message.geometry, kind: message.kind })
          return super.postMessage(message, options)
        }
      }
    })
    // A fresh browser context uses only this test fixture's memory/local save.
    await page.goto(new URL('/tests/fixtures/studio-solve.html', origin).href)
    await page.waitForFunction(() => !!window.solveHarness)
    const prepared = await page.evaluate(async kind => {
      const { Game } = await import('/src/core/economy/game.ts')
      const { R } = await import('/src/core/registry/index.ts')
      const { serialize } = await import('/src/core/save/save.ts')
      const { createSaveSimulation, adoptSimulation } = await import('/src/ui/saveSimulation.ts')
      const { game, useStudio, useUI, saveCurrent, resetCounts } = window.solveHarness
      const g = new Game()
      g.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
      g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
      g.state.ward = 6; g.state.flags.started = 1; g.state.upgrades['u.slots'] = 5
      const shapes = Array.from({ length: 16 }, (_, i) => ({ id: `s${i + 1}`, seq: i + 1,
        prim: 'circle', p: { cx: 0, cy: 0, r: .2 + i * .04 } }))
      if (kind === 'arc') shapes.push({ id: 's17', seq: 17, prim: 'arc', p: { x1: -.5, y1: 0, x2: .5, y2: 0, h: .25 } })
      const id = 'd2', doc = { shapes, nextSeq: shapes.length + 1 }
      g.state.designs[id] = { id, name: '离线增幅阵', doc, rev: 1, created: 1, updated: 1, history: [] }
      g.state.designOrder = [id]; g.state.nextId = 4
      g.state.blueprint.nodes.push({ id: 'n3', type: 'sigil', design: id, x: 0, y: 0 })
      if (kind === 'paused') g.state.studioDraft = { designId: id, name: '离线增幅阵', doc, solveEnabled: false }
      g.invalidate()
      const session = createSaveSimulation(), now = g.state.lastSeen + 120_000
      try {
        let reply = await session.send({ kind: 'begin', raw: serialize(g.state), now, offline: true })
        for (let i = 0; reply.progress && i < 100; i++) reply = await session.send({ kind: 'advance', now })
        if (reply.progress) throw new Error('Offline settlement did not finish')
        reply = await session.send({ kind: 'handoff', now })
        game.state = g.state; adoptSimulation(game, reply)
      } finally { session.dispose() }
      const cached = { geometry: !!game.peekAnalysis(id), production: !!game.peekProductionShape(id),
        curveMetadata: !!game.peekAnalysis(id)?.curveQuality }
      window.probeWorkers = []; resetCounts()
      useStudio.getState().load(id)
      if (kind === 'pending-save') saveCurrent()
      useUI.getState().openStudio(id)
      return cached
    }, kind)
    await page.waitForFunction(kind => kind === 'paused' ? !!document.querySelector('.solve-paused')
      : window.solveHarness.useStudio.getState().solveReady || !!document.querySelector('[data-solve-error="true"]'), kind, { timeout: 45000 })
    const result = await page.evaluate(() => {
      const { game, useStudio, report } = window.solveHarness, st = useStudio.getState()
      return { ...report(), workers: window.probeWorkers, revision: game.state.designs[st.designId].rev,
        failed: !!document.querySelector('[data-solve-error="true"]') }
    })
    await page.screenshot({ path: resolve(out, `${kind}.png`) })
    reports.push({ kind, prepared, ...result, errors })
    await page.close()
  }
  await writeFile(resolve(out, 'report.json'), JSON.stringify(reports, null, 2))
  for (const row of reports) {
    assert.deepEqual(row.errors, [], row.kind)
    assert.equal(row.failed, false, row.kind)
    assert.equal(row.prepared.geometry && row.prepared.production && row.prepared.curveMetadata, true, row.kind)
    assert.equal(row.unresolved, false, row.kind)
    assert.equal(row.revision, 1, row.kind)
    assert.equal(row.enabled, row.kind !== 'paused', row.kind)
    if (row.kind === 'paused') assert.equal(row.workers.length, 0)
    else {
      assert.equal(row.ready, true, row.kind)
      assert.equal(row.geometry, 0, row.kind)
      assert.equal(row.workers.some(job => job.role === 'analysis' && job.shapes), false, row.kind)
      assert.equal(row.workers.filter(job => job.role === 'economy' && job.shapes).every(job => job.geometrySeed), true, row.kind)
    }
  }
  console.log(JSON.stringify({ passed: true, cases: reports.length, out }))
} finally { await browser.close() }
