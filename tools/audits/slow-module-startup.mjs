// Production-build slow-download regression; serves only localhost and uses fresh storage.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'
const out = path.resolve(process.argv[2] ?? 'F:/temp/codex/slow-module-startup')
const expectGrace = process.env.EXPECT_GRACE === '1'
const dist = path.resolve('dist')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const report = { expectGrace, indexSha256: createHash('sha256').update(await readFile(path.join(dist, 'index.html'))).digest('hex'), checks: [], errors: [] }
const check = (name, ok) => { assert.ok(ok, name); report.checks.push(name); console.log('PASS ' + name) }
let release, firstRequest
const gate = new Promise(resolve => { release = resolve })
const requested = new Promise(resolve => { firstRequest = resolve })
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname
    const file = path.resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname))
    if (!file.startsWith(dist + path.sep) || !(await stat(file)).isFile()) { res.writeHead(404).end(); return }
    if (/\/assets\/mount-.*\.js$/.test(pathname)) { firstRequest(); await gate }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
    createReadStream(file).pipe(res)
  } catch { res.writeHead(404).end() }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
report.browser = browser.version()
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await silenceBrowserContext(context)
  await context.addInitScript(() => {
    window.saveDatabaseOpens = 0
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (name, ...args) { if (name === 'sigilwright.saves.v1') window.saveDatabaseOpens++; return open.call(this, name, ...args) }
  })
  const page = await context.newPage()
  page.on('pageerror', e => report.errors.push(e.message))
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'domcontentloaded' })
  await requested
  console.log('Holding actual mount chunk past 30s watchdog')
  await page.waitForTimeout(31_000)
  report.beforeRelease = await page.locator('#startup-status').innerText()
  if(await page.locator('.startup-report').count())await page.locator('.startup-report').evaluate(el=>{el.open=true})
  await page.waitForTimeout(50)
  report.diagnostic = await page.locator('#startup-status textarea').count() ? await page.locator('#startup-status textarea').inputValue() : null
  const alert = await page.locator('#startup-status[role="alert"]').count()
  check('no save is read or written while game module is pending', await page.evaluate(() => window.saveDatabaseOpens === 0 && localStorage.getItem('sigilwright.save.v1') === null && localStorage.getItem('sigilwright.save.backend.v1') === null))
  if (expectGrace) {
    check('slow module retains a waiting surface', alert === 0 && /资源仍在加载/.test(report.beforeRelease))
    check('waiting surface provides reload without clear-data controls', /重新载入/.test(report.beforeRelease) && !/清除游戏数据/.test(report.beforeRelease))
    if(await page.locator('.startup-meter').count()){
      const diagnostic=JSON.parse(report.diagnostic)
      check('production diagnostic identifies pending main chunk',diagnostic.startup.assets.some(a=>/\/mount-.*\.js$/.test(a.url)&&a.state==='pending'))
      check('production loading meter remains available before game code arrives',await page.locator('.startup-meter').count()===1)
      check('startup theme is inline and independent of game stylesheet',await page.locator('#startup-theme').count()===1)
    }
  } else check('old build permanently fails after 30s', alert === 1 && /启动超时/.test(report.diagnostic ?? ''))
  if(await page.locator('.startup-report').count())await page.locator('.startup-report').evaluate(el=>{el.open=false})
  await page.locator('#startup-status').evaluate(el=>{el.scrollTop=0})
  await page.screenshot({ path: path.join(out, 'waiting.png') })
  release()
  await page.waitForTimeout(3000)
  report.afterRelease = { title: await page.locator('.ts-go').count(), recovery: await page.locator('#startup-status[role="alert"]').count() }
  if (expectGrace) {
    await page.locator('.ts-go').waitFor({ timeout: 15_000 })
    check('late module proceeds to actual title interface', await page.locator('.ts-go').isVisible() && await page.locator('#startup-status').evaluate(el => el.hidden))
    await page.locator('.ts-settings').click()
    await page.getByRole('dialog').waitFor()
    check('title settings remain interactive', await page.getByRole('dialog').isVisible())
    check('no unhandled browser errors', report.errors.length === 0)
  } else check('late module cannot start the old failed build', report.afterRelease.title === 0 && report.afterRelease.recovery === 1)
  await page.screenshot({ path: path.join(out, 'after-release.png') })
} finally {
  release()
  await writeFile(path.join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  await browser.close()
  await new Promise(resolve => server.close(resolve))
}
