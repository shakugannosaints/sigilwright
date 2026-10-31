// Isolated raw-save audit and genuine cross-origin classic-script error delivery.
// node tools/audits/opaque-startup-error.mjs LOCAL_URL RAW_BACKUP OUTPUT
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer as viteServer } from 'vite'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const [base = 'http://127.0.0.1:3214', input, output = 'F:/temp/codex/opaque-startup-error'] = process.argv.slice(2)
if (!input || !['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Use localhost and a raw recovery file')
const out = path.resolve(output)
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const bytes = await readFile(input), backup = JSON.parse(bytes)
const report = { inputSha256: createHash('sha256').update(bytes).digest('hex'), checks: [], nativeErrors: [], pageErrors: [] }
const check = (name, value) => { assert.ok(value, name); report.checks.push(name); console.log('PASS ' + name) }
const ssr = await viteServer({ configFile: false, cacheDir: path.join(out, 'ssr-cache'), appType: 'custom', server: { middlewareMode: true, ws: false, hmr: false, watch: null } })
let raw
try {
  await ssr.ssrLoadModule('/src/content/index.ts')
  const { joinSave } = await ssr.ssrLoadModule('/src/core/save/parts.ts')
  const { decodeSaveBytes } = await ssr.ssrLoadModule('/src/core/save/limits.ts')
  const { deserialize, pack } = await ssr.ssrLoadModule('/src/core/save/save.ts')
  const records = Object.fromEntries(backup.database.records.map(r => {
    assert.equal(r.key[0], backup.slot)
    return [r.key[1], new TextDecoder('utf-8', { fatal: true }).decode(decodeSaveBytes(Buffer.from(r.data, 'base64')))]
  }))
  check('all compressed records decode', Object.keys(records).length === backup.database.records.length)
  raw = joinSave({ ...backup.database.head, records })
  check('complete manifest joins', typeof raw === 'string')
  const state = deserialize(raw)
  report.save = { schema: state.schema, economyVersion: state.economyVersion, ward: state.ward, designs: state.designOrder.length,
    blueprintNodes: state.blueprint.nodes.length, blueprintLinks: state.blueprint.links.length, draft: !!state.studioDraft, heritage: !!state.heritage }
  check('native deserializer preserves all designs and progress', state.ward === backup.diagnostics.slot.ward && state.designOrder.length === backup.database.head.designs.length)
  await writeFile(path.join(out, 'reconstructed-save.txt'), pack('SW1.', raw))
} finally { await ssr.close() }

const external = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('throw new Error("isolated external script exception");') })
await new Promise(resolve => external.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
let page
const deadline = setTimeout(() => { void browser.close() }, 150_000)
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  await silenceBrowserContext(context)
  // Start the clock near the supplied moment, preserving live elapsed time.
  await context.addInitScript(now => { const NativeDate = Date, start = NativeDate.now(); const current = () => now + NativeDate.now() - start; window.Date = class extends NativeDate { constructor(...args) { super(...(args.length ? args : [current()])) } static now() { return current() } } }, backup.diagnostics.slot.lastSeen + 5000)
  page = await context.newPage()
  page.on('pageerror', error => report.pageErrors.push(error.message))
  await page.route('**/__isolated_seed', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Isolated seed</title>' }))
  await page.goto(`${base}/__isolated_seed`)
  await page.evaluate(async backup => {
    for (const [key, value] of Object.entries(backup.storage)) if (value !== null) localStorage.setItem(key, value)
    localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ guide: false, music: 0, sfx: 0, geometrySound: false, reduceMotion: true }))
    const db = await new Promise((resolve, reject) => { const r = indexedDB.open('sigilwright.saves.v1', 1); r.onupgradeneeded = () => { r.result.createObjectStore('slots', { keyPath: 'slot' }); r.result.createObjectStore('records', { keyPath: 'key' }) }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })
    await new Promise((resolve, reject) => { const tx = db.transaction(['slots', 'records'], 'readwrite'); tx.objectStore('slots').put(backup.database.head); for (const r of backup.database.records) tx.objectStore('records').put({ key: r.key, data: Uint8Array.from(atob(r.data), c => c.charCodeAt(0)) }); tx.oncomplete = resolve; tx.onabort = () => reject(tx.error) })
    db.close()
  }, backup)
  await page.goto(base)
  await page.locator('.ts-go:not(:disabled)').waitFor({ timeout: 90_000 })
  check('supplied save reaches enabled continue button', true)
  await page.locator('.ts-go').click()
  await page.locator('.topbar').waitFor({ state: 'attached', timeout: 30_000 })
  await page.waitForTimeout(2500)
  const collect = page.getByRole('button', { name: '收下', exact: true })
  if (await collect.isVisible()) await collect.click()
  await page.screenshot({ path: path.join(out, 'loaded-save.png') })
  const loaded = await page.evaluate(async () => {
    const r = await import('/src/ui/runtime.ts')
    return { canPlay: r.canPlaySave(), status: r.saveStatus(), ward: r.game.state.ward, designs: r.game.state.designOrder.length }
  })
  report.loaded = loaded
  check('save runs without a fatal recovery screen', loaded.canPlay && await page.locator('#startup-status[role="alert"]').count() === 0)
  check('loaded save retains all eleven works', loaded.ward === report.save.ward && loaded.designs === report.save.designs)
  check('loading supplied save emits no uncaught game errors', report.pageErrors.length === 0)
  await page.evaluate(() => {
    window.observedErrors = []
    window.addEventListener('error', e => { if (e instanceof ErrorEvent) window.observedErrors.push({ message: e.message, filename: e.filename, lineno: e.lineno, colno: e.colno, hasError: e.error != null }) })
  })
  await page.evaluate(src => new Promise(resolve => { const script = document.createElement('script'); script.src = src; script.onload = resolve; script.onerror = resolve; document.body.append(script) }), `http://127.0.0.1:${external.address().port}/optional.js`)
  await page.waitForTimeout(300)
  report.nativeErrors = await page.evaluate(() => window.observedErrors)
  await page.screenshot({ path: path.join(out, 'after-external-error.png') })
  check('browser delivers exact opaque Script error envelope', report.nativeErrors.some(e => e.message === 'Script error.' && !e.filename && !e.lineno && !e.colno && !e.hasError))
  check('opaque external error keeps loaded game running', await page.locator('#startup-status[role="alert"]').count() === 0 && await page.locator('.topbar').isVisible())
  await page.locator('[data-guide="nav-codex"]').click()
  await page.locator('.cx-research-canvas').waitFor()
  check('research navigation remains interactive after opaque error', await page.locator('.cx-node').count() > 0)
  // A real source-attributed game exception must still activate recovery.
  await page.evaluate(() => { setTimeout(() => { throw new Error('isolated real game exception') }, 0) })
  await page.locator('#startup-status[role="alert"]').waitFor()
  check('real game exception still stops and exposes recovery', await page.locator('#ui').evaluate(el => el.hidden && el.inert))
} finally {
  clearTimeout(deadline)
  if (page && !page.isClosed()) {
    report.finalInterface = await page.evaluate(() => ({ title: !!document.querySelector('.title-screen'), alert: document.querySelector('#startup-status[role="alert"] textarea')?.value })).catch(() => null)
    await page.screenshot({ path: path.join(out, 'final-interface.png'), timeout: 5000 }).catch(() => {})
  }
  check('original recovery file remains byte-identical', createHash('sha256').update(await readFile(input)).digest('hex') === report.inputSha256)
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await browser.close()
  await new Promise(resolve => external.close(resolve))
}
