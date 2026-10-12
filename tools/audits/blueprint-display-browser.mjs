/** Native Edge acceptance of the read-only display boundary, not online economy timing. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { chromium } from 'playwright'

const origin = process.argv[2] ?? 'http://127.0.0.1:5197'
const input = process.argv[3]
const output = process.argv[4] ?? 'F:/temp/codex/sigilwright-blueprint-display-20261012/results.json'
const sha = value => createHash('sha256').update(value).digest('hex')
const sources = ['src/core/economy/game.ts', 'src/ui/compute.worker.ts', 'src/ui/blueprint/blueprintPreview.ts',
  'src/ui/blueprint/blueprintPreviewClient.ts', 'src/ui/blueprint/blueprintPreviewEngine.ts', 'src/ui/blueprint/BlueprintDisplay.tsx',
  'src/ui/shell/shellPreview.ts', 'src/ui/shell/shell.worker.ts', 'src/ui/shell/shellPreviewClient.ts', 'src/ui/snapshotPreviewClient.ts']
const sourceHashes = Object.fromEntries(sources.map(path => [path, sha(readFileSync(path))]))
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const result = { origin, browser: 'installed Edge', sourceHashes, errors: [], warnings: [], windowErrors: [], checks: [] }
const isolated = data => {
  assert.equal(data.graphReads, 0); assert.equal(data.analysisReads, 0); assert.equal(data.productionReads, 0)
  assert.equal(data.cachedGraph, false)
}
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', error => result.errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'warning') result.warnings.push(msg.text()) })
  await page.addInitScript(() => { window.fixtureErrors = []; window.addEventListener('error', event => window.fixtureErrors.push(event.message)) })
  await page.goto(origin + '/tests/fixtures/blueprint-display.html')
  await page.waitForFunction(() => window.blueprintDisplayHarness?.report().ready)
  const cold = await page.evaluate(() => window.blueprintDisplayHarness.report())
  isolated(cold); assert.equal(cold.previewShapes, 1)
  result.checks.push({ scenario: 'cold', ...cold })
  await page.evaluate(() => { window.blueprintDisplayHarness.edit(.7); window.blueprintDisplayHarness.edit(.8); window.blueprintDisplayHarness.edit(.75) })
  await page.waitForFunction(() => window.blueprintDisplayHarness.report().ready && window.blueprintDisplayHarness.report().previewShapes === 2)
  const edited = await page.evaluate(() => window.blueprintDisplayHarness.report())
  isolated(edited); assert.notEqual(edited.output, cold.output)
  result.checks.push({ scenario: 'latest-edit', ...edited })
  await page.evaluate(() => window.blueprintDisplayHarness.replaceOwner())
  await page.waitForFunction(() => window.blueprintDisplayHarness.report().ready)
  const sameKeyOwner = await page.evaluate(() => window.blueprintDisplayHarness.report())
  isolated(sameKeyOwner); assert.equal(sameKeyOwner.output, edited.output)
  result.checks.push({ scenario: 'same-key-owner', ...sameKeyOwner })
  if (input) {
    const code = readFileSync(input, 'utf8')
    result.inputSha256 = createHash('sha256').update(code).digest('hex')
    await page.evaluate(code => window.blueprintDisplayHarness.load(code), code)
    await page.waitForFunction(() => window.blueprintDisplayHarness.report().ready, {}, { timeout: 120000 })
    const saved = await page.evaluate(() => window.blueprintDisplayHarness.report())
    isolated(saved); assert.ok(saved.nodeCount > 2)
    result.checks.push({ scenario: 'supplied-save-owner', ...saved })
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  mobile.on('pageerror', error => result.errors.push(error.message))
  mobile.on('console', msg => { if (msg.type() === 'warning') result.warnings.push(msg.text()) })
  await mobile.addInitScript(() => { window.fixtureErrors = []; window.addEventListener('error', event => window.fixtureErrors.push(event.message)); window.originalWorker = window.Worker; window.Worker = undefined })
  await mobile.goto(origin + '/tests/fixtures/blueprint-display.html')
  await mobile.waitForFunction(() => window.blueprintDisplayHarness?.report().error)
  const unavailable = await mobile.evaluate(() => window.blueprintDisplayHarness.report())
  isolated(unavailable); assert.equal(unavailable.ready, false)
  result.checks.push({ scenario: 'worker-unavailable', ...unavailable })
  await mobile.evaluate(() => { window.Worker = window.originalWorker })
  await mobile.getByRole('button', { name: '重新分析', exact: true }).click()
  await mobile.waitForFunction(() => window.blueprintDisplayHarness.report().ready)
  const retried = await mobile.evaluate(() => window.blueprintDisplayHarness.report())
  isolated(retried); assert.equal(retried.error, false)
  result.checks.push({ scenario: 'retry', ...retried })
  result.windowErrors.push(...await page.evaluate(() => window.fixtureErrors), ...await mobile.evaluate(() => window.fixtureErrors))
  await page.goto(origin + '/tests/fixtures/compute-workers.html')
  result.workers = await page.evaluate(async () => {
    const { computeWorkerCases } = await import('/tests/fixtures/compute-workers.ts')
    const { unpackShell } = await import('/src/ui/shell/shellPreview.ts')
    const replies = []
    for (const job of computeWorkerCases()) {
      const worker = new Worker('/src/ui/compute.worker.ts', { type: 'module', name: job.role })
      let count = 0, geometryRows = 0
      for (const request of job.requests) await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(job.role + ' timeout')), 30000)
        worker.onerror = event => { clearTimeout(timeout); reject(new Error(event.message)) }
        worker.onmessage = ({ data }) => {
          if (data.error) { clearTimeout(timeout); reject(new Error(job.role + ': ' + data.error)); return }
          if (typeof data.performanceMs === 'number') return
          count++
          if(job.role==='shell' && typeof data.preview!=='string'){
            const display=unpackShell(data.preview)
            if(!data.cacheOnly || display.geometry.length!==1){clearTimeout(timeout);reject(new Error('shell geometry must be one silent cache packet'));return}
            const features=display.geometry[0].preview.analysis.features
            if(!(features.src instanceof Map) || !(features.applied instanceof Set)){clearTimeout(timeout);reject(new Error('shell geometry lost native collections'));return}
            geometryRows+=display.geometry.length
          }
          if (Object.entries(job.terminal).every(([key, value]) => value === true ? Boolean(data[key]) : data[key] === value)) {
            clearTimeout(timeout); resolve()
          }
        }
        worker.postMessage(request)
      })
      worker.terminate(); if(job.role==='shell' && !geometryRows)throw new Error('shell geometry handoff missing')
      replies.push({ role: job.role, replies: count, ...(job.role==='shell'?{geometryRows}:{}) })
    }
    return replies
  })
  assert.equal(result.workers.length, 10)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.warnings, [])
  assert.deepEqual(result.windowErrors, [])
  for (const [path, hash] of Object.entries(sourceHashes)) assert.equal(sha(readFileSync(path)), hash, 'Source changed during acceptance')
  result.limits = 'Isolated rendering fixture; confirms no live solve reads, native Worker contracts and recovery. No claim of whole-App FPS, Firefox validation, or off-main-thread authoritative ticks/purchases/resets.'
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, checks: result.checks, workers: result.workers, errors: result.errors }))
} finally { await browser.close() }
