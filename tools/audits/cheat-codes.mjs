/** Exercise the production console through real UI, observing public SW1 exports.
 * pnpm build && node tools/audits/cheat-codes.mjs OUTPUT
 * CHEAT_ENGINE=webkit selects the installed WebKit runtime.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from 'playwright'
import { createServer as viteServer } from 'vite'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-cheat-codes-20261027')
await mkdir(path.join(out, 'browser-temp'), { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = path.join(out, 'browser-temp')
const engine = process.env.CHEAT_ENGINE ?? 'chromium'
const report = { engine, clientDate: '2026-10-27', version: JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')).version,
  checks: [], timings: [], errors: [], production: true, realDevices: 0 }
const check = (label, condition) => { assert.ok(condition, label); report.checks.push(label); console.log('PASS ' + label) }
const ssr = await viteServer({ root, logLevel: 'error', cacheDir: path.join(out, 'ssr-cache'), optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
let catalog
try {
  await ssr.ssrLoadModule('/src/content/index.ts')
  const { R } = await ssr.ssrLoadModule('/src/core/registry/index.ts')
  catalog = { named: R.named.all().map(n => n.id), ley: R.leyNamed.all().map(n => n.id),
    techniques: R.techniques.all().map(t => t.id), exploration: R.rules.all().filter(r => r.discovery === 'explore').map(r => r.id),
    research: R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink').map(r => ({ id: r.id, levels: r.levels ?? 1 })),
    retired: R.research.all().filter(r => r.disabled || r.retired && !r.id.startsWith('r.coating.') || r.branch === 'ink').map(r => r.id),
    stars: R.stars.all().map(s => s.id), ward: Math.max(...R.wardTiers.all().map(w => w.tier)) }
} finally { await ssr.close() }
const dist = path.join(root, 'dist')
report.indexSha256 = createHash('sha256').update(await readFile(path.join(dist, 'index.html'))).digest('hex')
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = path.resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname))
    if (!file.startsWith(dist + path.sep)) { res.writeHead(403).end(); return }
    const info = await stat(file)
    if (!info.isFile()) throw new Error('Not a file')
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    createReadStream(file).pipe(res)
  } catch { res.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`
let browser, currentPage
const deadline = setTimeout(() => { void browser?.close() }, 180_000)
const meaning = s => JSON.stringify({ res: s.res, upgrades: s.upgrades, research: s.research, rules: s.rules, stars: s.stars,
  designs: s.designs, designOrder: s.designOrder, blueprint: s.blueprint, ley: s.ley, named: s.named, album: s.album, ward: s.ward })
const log = s => s.speedrun ? JSON.parse(inflateSync(Buffer.from(s.speedrun.log.slice(5), 'base64')).toString()) : []
async function open(speedrun = false, mode = 'none') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await silenceBrowserContext(context)
  await context.addInitScript(mode => {
    const key = 'sigilwright.settings.v1', settings = JSON.parse(localStorage.getItem(key) ?? '{}')
    localStorage.setItem(key, JSON.stringify({ ...settings, guide: false, reduceMotion: true, performanceWarnings: false }))
    window.cheatAudit = { mode, workers: [], beats: 0 }
    setInterval(() => window.cheatAudit.beats++, 50)
    const Native = window.Worker
    if (mode === 'unsupported') { window.Worker = undefined; return }
    window.Worker = class extends Native {
      constructor(url, options) {
        const tracked = options?.name === 'testCode', fault = window.cheatAudit.mode
        if (tracked && fault === 'construct') throw new Error('Fixture Worker construction denied')
        if (tracked && fault === 'malformed') url = URL.createObjectURL(new Blob(['self.onmessage = () => self.postMessage(null)'], { type: 'text/javascript' }))
        if (tracked && fault === 'runtime') url = URL.createObjectURL(new Blob(['throw new Error("Fixture Worker runtime failure")'], { type: 'text/javascript' }))
        super(url, options)
        if (!tracked) return
        const row = { stopped: false }, post = this.postMessage.bind(this), terminate = this.terminate.bind(this)
        window.cheatAudit.workers.push(row)
        this.postMessage = (...args) => { if (fault !== 'hold') post(...args) }
        this.terminate = () => { row.stopped = true; terminate() }
      }
    }
  }, mode)
  const page = currentPage = await context.newPage()
  page.setDefaultTimeout(15_000)
  page.on('pageerror', error => report.errors.push(error.message))
  await page.goto(url, { waitUntil: 'load' })
  await page.locator('.ts-go:enabled').waitFor()
  if (speedrun) await page.locator('.ts-speedrun input').check()
  await page.locator('.ts-go').click()
  await page.locator('.cmdbar textarea').waitFor()
  return { context, page }
}
async function snapshot(page, name) {
  const compact = page.locator('.save-status-button:visible')
  if (await compact.count()) await compact.click()
  else await page.locator('.save-health > button').last().click()
  await page.locator('.modal .set-code-acts').first().getByRole('button', { name: '生成并复制', exact: true }).click()
  const code = await page.locator('.modal textarea[readonly]').inputValue()
  assert.ok(code.startsWith('SW1.'))
  const state = JSON.parse(inflateSync(Buffer.from(code.slice(4), 'base64')).toString())
  await writeFile(path.join(out, `${engine}-${name}.txt`), code)
  await page.locator('.modal-head button').click()
  await page.locator('.modal').waitFor({ state: 'hidden' })
  return state
}
async function run(page, source, ok = true, ending = false) {
  const start = Date.now(), input = page.locator('.cmdbar textarea'), beats = await page.evaluate(() => window.cheatAudit.beats)
  await input.fill(source)
  await input.press('Enter')
  if (ok) await page.waitForFunction(() => { const el = document.querySelector('.cmdbar textarea'); return el && !el.readOnly && !el.value }, null, { timeout: 65_000 })
  else await page.locator('.cmd-msg.bad').waitFor({ timeout: 15_000 })
  if (ending) await page.getByRole('button', { name: '继续打磨', exact: true }).click()
  report.timings.push({ source: source.trim(), elapsedMs: Date.now() - start, expectedSuccess: ok, mainThreadBeats: await page.evaluate(() => window.cheatAudit.beats) - beats })
}
try {
  browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
  const { page, context } = await open()
  const before = await snapshot(page, 'normal-before')
  await page.locator('.cmdbar textarea').fill('whos')
  check('hidden inputs remain absent from autocomplete', await page.locator('.cmd-sug-row').count() === 0)
  for (const invalid of ['whosyourdaddy extra', 'thereisnospoon', 'for i=0..1 { tri; whosyourdaddy }']) await run(page, invalid, false)
  check('invalid inputs and loop effects preserve player content', meaning(await snapshot(page, 'invalid')) === meaning(before))
  await run(page, '  FKXQSVIVO50  ')
  const advanced = await snapshot(page, 'advanced')
  check('ordinary save advances fifty minutes', advanced.life.playTime - before.life.playTime >= 3000 && advanced.life.playTime - before.life.playTime < 3010)
  check('time advance preserves preview preference', await page.evaluate(() => JSON.parse(localStorage.getItem('sigilwright.settings.v1')).sigilPreviews !== false))
  await run(page, '  ISEEDEADPEOPLE  ')
  const discovered = await snapshot(page, 'discovered')
  check('all named figures and ley configurations are discovered', catalog.named.every(id => discovered.named[id]) && catalog.ley.every(id => discovered.flags['ley.' + id]))
  check('all exploration rules and techniques are granted', catalog.exploration.every(id => discovered.rules[id] === 'mastered') && catalog.techniques.every(id => discovered.techniques.includes(id)))
  check('discovery retains chapter and research', discovered.ward === before.ward && discovered.research.length === before.research.length)
  await run(page, 'iseedeadpeople')
  const repeatDiscovery = await snapshot(page, 'discovered-repeat')
  check('repeating discovery preserves resources and upgrade rewards', JSON.stringify(repeatDiscovery.res) === JSON.stringify(discovered.res) && JSON.stringify(repeatDiscovery.upgrades) === JSON.stringify(discovered.upgrades))
  await run(page, '  BLACKSHEEPWALL  ')
  const research = await snapshot(page, 'research')
  check('all current research is fully granted', catalog.research.every(r => research.research.includes(r.id) && (r.levels === 1 || research.researchLv[r.id] === r.levels)))
  check('research retains chapter and excludes retired branches', research.ward === before.ward && catalog.retired.every(id => !research.research.includes(id)))
  await run(page, '  WHOSYOURDADDY  ', true, true)
  const unlocked = await snapshot(page, 'unlocked')
  check('full unlock completes real graduation and current stars', unlocked.ward === catalog.ward && unlocked.flags.ending === 1 && unlocked.album.length === 7 && unlocked.album.every(e => e.stage === 3) && catalog.stars.every(id => unlocked.stars.includes(id)))
  check('full unlock installs a usable production blueprint', unlocked.blueprint.nodes.filter(n => n.design).length >= 10 && unlocked.blueprint.links.length > 0)
  const used = new Set(unlocked.blueprint.nodes.flatMap(n => n.design ? [n.design] : [])), pending = [...used]
  for (const id of pending) for (const shape of unlocked.designs[id]?.doc.shapes ?? []) if (shape.prim === 'sub') {
    const child = 'd' + shape.p.did
    if (!used.has(child)) { used.add(child); pending.push(child) }
  }
  check('all deployed recursive dependencies remain solved', [...used].every(id => !unlocked.designs[id].unresolved))
  check('successful preparation releases its Worker and pauses previews', await page.evaluate(() => window.cheatAudit.workers.length > 0 && window.cheatAudit.workers.every(w => w.stopped) && JSON.parse(localStorage.getItem('sigilwright.settings.v1')).sigilPreviews === false))
  await page.screenshot({ path: path.join(out, `${engine}-unlocked.png`) })
  await run(page, 'whosyourdaddy')
  const repeated = await snapshot(page, 'unlocked-repeat')
  check('repeated full unlock reuses library identities', JSON.stringify(repeated.designOrder) === JSON.stringify(unlocked.designOrder))
  await run(page, 'fkxqsvivo50')
  check('graduated time advance keeps the main thread responsive', report.timings.at(-1).elapsedMs < 1000 || report.timings.at(-1).mainThreadBeats >= 10)
  const afterProduction = await snapshot(page, 'production-advanced')
  check('fifty-minute simulation also works with graduated automation', afterProduction.life.playTime - repeated.life.playTime >= 3000 && Object.values(afterProduction.res).every(value => !/NaN|Infinity/.test(value)))
  await page.reload({ waitUntil: 'load' }); await page.locator('.ts-go:enabled').click()
  await page.locator('[data-guide="nav-studio"]:visible').waitFor()
  if (await page.locator('.modal').isVisible()) await page.locator('.modal-head button').click()
  await page.locator('[data-guide="nav-studio"]:visible').click()
  await page.locator('.cmdbar textarea').waitFor()
  const restored = await snapshot(page, 'restored')
  check('save reload retains unlock and all gifted library works', restored.flags.ending === 1 && JSON.stringify(restored.designOrder) === JSON.stringify(afterProduction.designOrder))
  await context.close()

  const speed = await open(true)
  const speedBefore = await snapshot(speed.page, 'speedrun-before')
  await run(speed.page, 'fkxqsvivo50', false)
  check('speedrun restriction explains the supported mode', (await speed.page.locator('.cmd-msg').innerText()).includes('普通存档'))
  const speedAfter = await snapshot(speed.page, 'speedrun-restricted')
  check('restricted time advance preserves content and test-tool log', meaning(speedAfter) === meaning(speedBefore) && log(speedAfter).flatMap(s => s.actions).every(a => a.type !== 'test-tool') && speedAfter.life.playTime - speedBefore.life.playTime < 10)
  await run(speed.page, 'whosyourdaddy', true, true)
  const speedUnlock = await snapshot(speed.page, 'speedrun-unlocked')
  check('full unlock works and records the actual operation in speedrun mode', speedUnlock.flags.ending === 1 && log(speedUnlock).flatMap(s => s.actions).filter(a => a.type === 'test-tool' && a.data.tool === 'whosyourdaddy').length === 1)
  await speed.context.close()

  for (const fault of ['construct', 'runtime', 'malformed', 'hold', 'hold-time', 'leave-time', 'unsupported']) {
    const { page, context } = await open(false, ['hold-time', 'leave-time'].includes(fault) ? 'hold' : fault)
    const initial = await snapshot(page, 'fault-' + fault + '-before')
    if (['hold', 'hold-time', 'leave-time'].includes(fault)) {
      await page.locator('.cmdbar textarea').fill(fault === 'hold' ? 'whosyourdaddy' : 'fkxqsvivo50'); await page.locator('.cmdbar textarea').press('Enter')
      await page.waitForFunction(() => window.cheatAudit.workers.length > 0)
      if (fault === 'leave-time') {
        await page.locator('[data-guide="nav-library"]:visible').click()
        await page.waitForFunction(() => window.cheatAudit.workers.every(w => w.stopped))
      } else {
        await page.getByRole('button', { name: '停止', exact: true }).click()
        await page.locator('.cmd-msg.bad').waitFor()
      }
    } else await run(page, 'whosyourdaddy', fault === 'unsupported', fault === 'unsupported')
    const final = await snapshot(page, 'fault-' + fault + '-after')
    check(fault + ': correct success or intact failed state', fault === 'unsupported' ? final.flags.ending === 1 : meaning(final) === meaning(initial))
    check(fault + ': all preparation workers are released', await page.evaluate(() => window.cheatAudit.workers.every(w => w.stopped)))
    await context.close()
  }
  check('no uncaught page exceptions', report.errors.length === 0)
  report.status = 'passed'
} catch (error) {
  report.status = 'failed'; report.failure = String(error)
  if (currentPage && !currentPage.isClosed()) {
    await currentPage.screenshot({ path: path.join(out, `${engine}-failure.png`) }).catch(() => {})
    await writeFile(path.join(out, `${engine}-failure.txt`), await currentPage.locator('body').innerText().catch(() => 'Page unavailable'))
  }
  throw error
} finally {
  clearTimeout(deadline)
  await writeFile(path.join(out, `${engine}-results.json`), JSON.stringify(report, null, 2) + '\n')
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
console.log(JSON.stringify({ engine, checks: report.checks.length, errors: report.errors, status: report.status, out }))
