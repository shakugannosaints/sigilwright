// Run pnpm build, then pnpm smoke. All progression uses real UI and pointer input.
// SW1 exports and IndexedDB are read only to verify production and persistence.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import { chromium } from 'playwright'
import { silenceBrowserContext } from './browser-test-audio.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.resolve(process.env.SMOKE_DIST ?? path.join(root, 'dist'))
const base = process.platform === 'win32' ? 'F:/temp/codex' : os.tmpdir()
const out = path.resolve(process.env.SMOKE_OUT ?? process.env.SHOTS_DIR ?? path.join(base, `sigilwright-smoke-${new Date().toISOString().replace(/[:.]/g, '-')}`))
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 180000)
assert(Number.isFinite(timeoutMs) && timeoutMs >= 1000, 'SMOKE_TIMEOUT_MS must be at least 1000')
await mkdir(out, { recursive: true })
const temp = await mkdtemp(path.join(out, 'browser-temp-'))
process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp
const result = { startedAt: new Date().toISOString(), status: 'running', dist, output: out, temporaryDirectory: temp, checks: [], errors: [], screenshots: [], observations: {} }
let browser, server, current, deadline, stopping = false
const started = Date.now()
const ensureActive = () => { if (stopping) throw new Error('Smoke cancelled') }
const contexts = []
const check = (name, detail) => { result.checks.push({ name, detail }); console.log(`smoke: PASS ${name}`) }
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' }

async function serve() {
  const index = await readFile(path.join(dist, 'index.html'))
  result.build = { indexSha256: createHash('sha256').update(index).digest('hex'), packageVersion: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version }
  ensureActive()
  server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      const file = path.resolve(dist, `.${pathname === '/' ? '/index.html' : pathname}`)
      const relative = path.relative(dist, file)
      if (relative.startsWith('..') || path.isAbsolute(relative)) { response.writeHead(403).end(); return }
      const info = await stat(file)
      if (!info.isFile()) { response.writeHead(404).end(); return }
      response.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': 'no-store' })
      const stream = createReadStream(file)
      stream.on('error', () => response.destroy())
      stream.pipe(response)
    } catch { response.writeHead(404).end() }
  })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  ensureActive()
  const address = server.address()
  assert(address && typeof address === 'object')
  const url = `http://127.0.0.1:${address.port}/`
  const served = await fetch(url)
  assert.equal(createHash('sha256').update(Buffer.from(await served.arrayBuffer())).digest('hex'), result.build.indexSha256, 'server must serve this dist/index.html')
  result.url = url
  return url
}
async function launchBrowser() {
  const choices = process.env.EDGE_PATH ? [{ executablePath: process.env.EDGE_PATH }] : [{}, { channel: 'msedge' }, { channel: 'chrome' }]
  const failures = []
  for (const choice of choices) {
    ensureActive()
    try {
      const remaining = Math.max(1, timeoutMs - (Date.now() - started))
      const launched = await chromium.launch({ headless: true, timeout: Math.min(30000, remaining), downloadsPath: temp, args: ['--mute-audio'], ...choice })
      if (stopping) { await launched.close(); throw new Error('Smoke cancelled during browser launch') }
      result.browser = { ...choice, version: launched.version() }
      return launched
    } catch (error) { failures.push(error.message) }
  }
  throw new Error(`No usable Chromium browser. Set EDGE_PATH if needed.\n${failures.join('\n')}`)
}
async function openPage(url, locale) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale, reducedMotion: 'reduce', acceptDownloads: true })
  if (stopping) { await context.close(); throw new Error('Smoke cancelled during context creation') }
  contexts.push(context)
  await silenceBrowserContext(context)
  const page = await context.newPage()
  current = page
  page.setDefaultTimeout(15000)
  page.setDefaultNavigationTimeout(30000)
  const record = (kind, message) => result.errors.push({ locale, kind, message })
  page.on('console', message => { if (message.type() === 'error') record('console', message.text()) })
  page.on('pageerror', error => record('pageerror', String(error)))
  page.on('crash', () => record('crash', 'page crashed'))
  page.on('response', response => { if (response.status() >= 400) record('http', `${response.status()} ${response.url()}`) })
  // Reload intentionally aborts in-flight requests; other network failures fail.
  page.on('requestfailed', request => {
    const error = request.failure()?.errorText ?? 'unknown network failure'
    if (error !== 'net::ERR_ABORTED') record('requestfailed', `${error} ${request.url()}`)
  })
  await page.goto(url, { waitUntil: 'load' })
  await page.locator('.title-screen .ts-go:enabled').waitFor()
  assert.equal(await page.evaluate(() => '__sw' in window || '__game' in window), false, 'production must not expose development game hooks')
  return { context, page }
}
async function shot(page, name) {
  const filename = `${name}.png`
  await page.screenshot({ path: path.join(out, filename), animations: 'disabled', timeout: 5000 })
  result.screenshots.push(filename)
}
async function closeModal(page) {
  await page.locator('.modal-head button').click()
  await page.locator('.modal').waitFor({ state: 'hidden' })
}
async function dismissTip(page) {
  const close = page.locator('.gt-close')
  if (await close.isVisible()) await close.click()
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y); await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 14 }); await page.mouse.up()
}
const world = (page, point) => page.locator('[data-studio-layer="geometry"] > g').first().evaluate((group, point) => {
  const matrix = group.getScreenCTM()
  if (!matrix) throw new Error('drawing transform unavailable')
  const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix)
  return { x: screen.x, y: screen.y }
}, point)
async function waitSaved(page) {
  await page.locator('.save-status-button:visible').click()
  await page.locator('.save-status-details').getByText(/存档已保存/).waitFor({ timeout: 20000 })
  await closeModal(page)
}
async function exportThroughUI(page, name, requireSolved = false) {
  await page.locator('.save-status-button:visible').click()
  await page.locator('.save-transfer > summary').click()
  let code, save
  const until = Date.now() + 15000
  do {
    await page.locator('.modal .set-code-acts').first().getByRole('button', { name: '生成并复制', exact: true }).click()
    code = await page.locator('.modal textarea[readonly]').inputValue()
    assert(code.startsWith('SW1.'), 'normal save export must use SW1')
    save = JSON.parse(inflateSync(Buffer.from(code.slice(4), 'base64')).toString('utf8'))
    if (!requireSolved || save.designOrder.every(id => !save.designs[id].unresolved)) break
    // A new saved identity can require its final worker result before use.
    // Read successive public exports; do not certify or enable it from the test.
    await new Promise(resolve => setTimeout(resolve, 150))
  } while (Date.now() < until)
  await writeFile(path.join(out, `${name}.txt`), code)
  await closeModal(page)
  return save
}
async function readStoredHead(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('sigilwright.saves.v1')
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => { request.transaction.abort(); reject(new Error('save database was absent')) }
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('slots', 'readonly')
      const rows = transaction.objectStore('slots').getAll()
      rows.onerror = () => { db.close(); reject(rows.error) }
      rows.onsuccess = () => { const value = rows.result; db.close(); resolve(value) }
    }
  }))
}
async function readStoredDesign(page, slot, id) {
  const bytes = await page.evaluate(({ slot, id }) => new Promise((resolve, reject) => {
    const request = indexedDB.open('sigilwright.saves.v1')
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => { request.transaction.abort(); reject(new Error('save database was absent')) }
    request.onsuccess = () => {
      const db = request.result
      const row = db.transaction('records', 'readonly').objectStore('records').get([slot, `design:${id}`])
      row.onerror = () => { db.close(); reject(row.error) }
      row.onsuccess = () => { db.close(); row.result ? resolve(Array.from(row.result.data)) : reject(new Error('saved work record was absent')) }
    }
  }), { slot, id })
  return JSON.parse(inflateSync(Buffer.from(bytes)).toString('utf8'))
}
async function run() {
  const url = await serve()
  browser = await launchBrowser()
  const { context: english, page: en } = await openPage(url, 'en-US')
  // Chinese is the product default. Choose English through its public picker.
  await en.locator('.language-toggle').click()
  await en.locator('.language-option[lang="en-US"]').click()
  await en.waitForFunction(() => document.documentElement.lang === 'en-US')
  assert.equal(await en.locator('.ts-go').innerText(), 'Start')
  await shot(en, '01-title-en')
  await en.locator('.ts-settings').click()
  assert.equal(await en.locator('.modal-title').innerText(), 'Settings')
  assert.deepEqual(await en.locator('.set-tabs button').evaluateAll(tabs => tabs.map(tab => tab.dataset.settingsTab)),
    ['general', 'visuals', 'play', 'controls', 'save', 'stats', 'about'])
  await shot(en, '02-settings-en')
  await closeModal(en)
  await en.reload({ waitUntil: 'load' })
  await en.locator('.ts-go:enabled').waitFor()
  assert.equal(await en.locator('html').getAttribute('lang'), 'en-US')
  check('English title, settings and language preference survive reload')
  await english.close()

  const { page } = await openPage(url, 'zh-CN')
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  assert.equal(await page.locator('.ts-go').innerText(), '开始')
  await shot(page, '03-title-zh')
  await page.locator('.ts-go').click()
  await page.locator('[data-studio-layer="geometry"]').waitFor()
  await dismissTip(page)
  await page.locator('[data-tool="tri"]').click()
  await drag(page, await world(page, { x: 0, y: 0 }), await world(page, { x: 0, y: 0.7 }))
  await page.locator('[data-tool="circle"]').click()
  await drag(page, await world(page, { x: 0, y: 0 }), await world(page, { x: 0, y: 0.7 }))
  await page.locator('.st-name').fill('冒烟验证·炎阵')
  await page.locator('.st-name').press('Enter')
  await page.waitForFunction(() => {
    const stage = document.querySelector('.studio-stage')
    return stage?.getAttribute('data-geometry-pending') === 'false' && stage?.getAttribute('data-economy-pending') === 'false' && stage?.getAttribute('data-solve-error') === 'false'
  })
  await shot(page, '04-drawn-sigil')
  await page.locator('[data-guide="save"]').click()
  await page.locator('.st-dot.saved').waitFor()
  await waitSaved(page)
  const savedWork = await exportThroughUI(page, 'after-drawing', true)
  result.observations.afterDrawing = savedWork.designs
  assert.equal(savedWork.designOrder.length, 1)
  assert(!savedWork.designs[savedWork.designOrder[0]].unresolved, 'completed workshop solve must be retained when saving a new work')
  await page.locator('[data-guide="nav-blueprint"]').click()
  await dismissTip(page)
  const item = page.locator('.lib-item').filter({ hasText: '冒烟验证·炎阵' })
  await item.locator('.lib-acts button').first().click()
  const generator = page.locator('[data-guide="node-sigil"]')
  const condenser = page.locator('[data-guide="node-condenser"]')
  await generator.locator('.bp-handle.source').waitFor()
  await dismissTip(page)
  // React Flow supports clicking an output and then an input to make a wire.
  // Locator clicks wait for the live handles to settle after node measurement.
  await generator.locator('.bp-handle.source').first().click()
  await condenser.locator('.bp-handle.target').first().click()
  await page.locator('.react-flow__edge').waitFor()
  await page.waitForFunction(() => Number.parseFloat(document.querySelector('[data-res="mana"] .res-rate')?.textContent ?? '') > 0)
  const amountBefore = await page.locator('[data-res="mana"] .res-amt').innerText()
  await page.waitForFunction(before => Number.parseFloat(document.querySelector('[data-res="mana"] .res-amt')?.textContent ?? '') > Number.parseFloat(before), amountBefore)
  await waitSaved(page)
  await shot(page, '05-connected-production')
  const before = await exportThroughUI(page, 'before-reload')
  assert.equal(before.designOrder.length, 1, 'new save has exactly the UI-created work')
  const designId = before.designOrder[0], design = before.designs[designId]
  assert.equal(design.name, '冒烟验证·炎阵')
  assert.deepEqual(design.doc.shapes.map(shape => shape.prim).sort(), ['circle', 'tri'])
  assert(!design.unresolved, 'saved work is solved')
  assert.equal(before.blueprint.nodes.length, 2)
  assert.equal(before.blueprint.links.length, 1)
  const sigil = before.blueprint.nodes.find(node => node.design === designId)
  const sink = before.blueprint.nodes.find(node => node.type === 'condenser')
  assert(sigil && sink)
  assert.equal(before.blueprint.links[0].from, sigil.id)
  assert.equal(before.blueprint.links[0].to, sink.id)
  assert(Number(before.res.mana) > 0, 'real production accumulated mana')
  const stored = await readStoredHead(page)
  assert.equal(stored.filter(head => !head.deleted).length, 1, 'isolated context persisted one save')
  assert(stored.some(head => head.designs?.includes(designId)), 'IndexedDB manifest includes saved work')
  let storedDesign
  const persistUntil = Date.now() + 15000
  do {
    storedDesign = await readStoredDesign(page, stored.find(head => !head.deleted).slot, designId)
    if (!storedDesign.unresolved) break
    await new Promise(resolve => setTimeout(resolve, 150))
  } while (Date.now() < persistUntil)
  await writeFile(path.join(out, 'stored-design.json'), JSON.stringify(storedDesign, null, 2))
  assert.deepEqual(storedDesign, design, 'confirmed IndexedDB record must match the solved exported work')
  result.observations.beforeReload = { mana: before.res.mana, designId, nodes: before.blueprint.nodes, links: before.blueprint.links, storedSequences: stored.map(head => head.seq) }
  check('Pointer drawing, solved save, library placement, actual wire and increasing mana', { mana: before.res.mana })
  await waitSaved(page)
  await page.reload({ waitUntil: 'load' })
  await page.locator('.ts-go:enabled').waitFor()
  assert.equal(await page.locator('.ts-go').innerText(), '继续')
  await page.locator('.ts-go').click()
  await page.locator('.bp-canvas').waitFor()
  if (await page.locator('.modal').isVisible()) {
    assert.match(await page.locator('.modal-title').innerText(), /离线/)
    await closeModal(page)
  }
  const after = await exportThroughUI(page, 'after-reload')
  await page.locator('[data-guide="node-sigil"]').waitFor()
  await page.locator('.react-flow__edge').waitFor()
  await page.waitForFunction(() => Number.parseFloat(document.querySelector('[data-res="mana"] .res-rate')?.textContent ?? '') > 0)
  assert.deepEqual(after.designOrder, before.designOrder)
  assert.deepEqual(after.designs[designId], before.designs[designId], 'work contents survive reload')
  assert.deepEqual(after.blueprint.nodes, before.blueprint.nodes, 'node types, references and positions survive reload')
  assert.deepEqual(after.blueprint.links, before.blueprint.links, 'actual wiring survives reload')
  assert(Number(after.res.mana) >= Number(before.res.mana), 'saved resources survive reload')
  const resumed = await page.locator('[data-res="mana"] .res-amt').innerText()
  await page.waitForFunction(before => Number.parseFloat(document.querySelector('[data-res="mana"] .res-amt')?.textContent ?? '') > Number.parseFloat(before), resumed)
  await shot(page, '06-restored-production')
  result.observations.afterReload = { mana: after.res.mana, designId, nodes: after.blueprint.nodes.length, links: after.blueprint.links.length }
  check('Confirmed save reload restores identical work, nodes and wire, with continued production')
  await page.locator('[data-guide="nav-library"]').click()
  await page.locator('.wiki-library').waitFor()
  await shot(page, '07-library-zh')
  check('Chinese knowledge library opens from the production shell')
  assert.deepEqual(result.errors, [], 'browser errors and failed resources are release blockers')
}

let interrupt
const cancelled = new Promise((_, reject) => { interrupt = reject })
const onInt = () => interrupt(new Error('Interrupted by SIGINT'))
const onTerm = () => interrupt(new Error('Interrupted by SIGTERM'))
process.once('SIGINT', onInt); process.once('SIGTERM', onTerm)
const work = run()
try {
  await Promise.race([work, cancelled, new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error(`Smoke exceeded ${timeoutMs} ms`)), timeoutMs) })])
  result.status = 'passed'
} catch (error) {
  stopping = true
  result.status = 'failed'; result.failure = error.stack ?? String(error)
  if (current && !current.isClosed()) {
    await shot(current, 'failure').catch(() => {})
    await writeFile(path.join(out, 'failure-dom.txt'), await current.locator('body').innerText({ timeout: 2000 }).catch(() => '')).catch(() => {})
  }
  console.error(`smoke: FAIL ${error.message ?? error}`)
  process.exitCode = 1
} finally {
  clearTimeout(deadline)
  for (const context of contexts) await context.close().catch(() => {})
  await browser?.close().catch(() => {})
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) }
  // Launch may have been in flight at the deadline. Its cancellation guard
  // closes a late browser; wait for it before deleting that run's temp files.
  await work.catch(() => {})
  assert.equal(path.dirname(temp), out, 'temporary browser directory must remain inside the output directory')
  // Only this run's dedicated browser directory is disposable; retain evidence.
  await rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(error => { result.cleanupError = String(error); process.exitCode = 1; result.status = 'failed' })
  process.removeListener('SIGINT', onInt); process.removeListener('SIGTERM', onTerm)
  result.finishedAt = new Date().toISOString()
  await writeFile(path.join(out, 'result.json'), JSON.stringify(result, null, 2))
  console.log(`smoke: ${result.status.toUpperCase()} — ${out}`)
}
