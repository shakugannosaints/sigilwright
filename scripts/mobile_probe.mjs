// Mobile probe: emulates a phone (touch, DPR 3), loads the app, runs steps, captures screenshots + errors.
// Usage: node scripts/mobile_probe.mjs [steps...]  env: PROBE_W/PROBE_H (default 390x844), PROBE_SAVE, PROBE_FRESH
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from './browser-test-audio.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const URL = process.env.PROBE_URL ?? 'http://127.0.0.1:3000/'
const OUT = process.env.PROBE_OUT ?? (process.platform === 'win32' ? 'F:/temp/codex/sigilwright-mobile-probe' : '/tmp/mprobe')
mkdirSync(OUT, { recursive: true })
if (process.platform === 'win32') process.env.TEMP = process.env.TMP = process.env.TMPDIR = OUT
const W = Number(process.env.PROBE_W ?? 390), H = Number(process.env.PROBE_H ?? 844)
const WK = process.env.BROWSER === 'webkit'
const browser = WK ? await webkit.launch() : await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : process.platform === 'win32' ? { channel: 'msedge' } : { executablePath: '/usr/bin/chromium' }), args: ['--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' })
await silenceBrowserContext(ctx)
const page = await ctx.newPage()
const logs = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`))
if (process.env.PROBE_SAVE) await page.addInitScript(s => { if (!sessionStorage.getItem('probe-save')) { localStorage.setItem('sigilwright.save.v1', s); sessionStorage.setItem('probe-save', '1') } }, process.env.PROBE_SAVE)
if (process.env.PROBE_FRESH) await page.addInitScript(() => { if (!sessionStorage.getItem('probe-init')) { localStorage.clear(); sessionStorage.setItem('probe-init', '1') } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)
let n = 0
const shot = async name => { await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` }) }
for (const s of process.argv.slice(2)) {
  const [cmd, ...rest] = s.split(':'); const arg = rest.join(':')
  try {
    if (cmd === 'log') logs.push(arg)
    else if (cmd === 'shot') await shot(arg || 'view')
    else if (cmd === 'wait') await page.waitForTimeout(Number(arg))
    else if (cmd === 'tap') { const [x, y] = arg.split(',').map(Number); await page.touchscreen.tap(x, y) }
    else if (cmd === 'click') await page.click(arg, { timeout: 4000 })
    else if (cmd === 'text') await page.getByText(arg, { exact: false }).first().click({ timeout: 4000 })
    else if (cmd === 'eval') logs.push(`[eval] ${JSON.stringify(await page.evaluate(arg))}`)
    else if (cmd === 'swipe') { // swipe:x1,y1,x2,y2 via touch events through CDP
      const [x1, y1, x2, y2] = arg.split(',').map(Number)
      if (WK) { await page.touchscreen.tap(x2, y2); continue }
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x1, y: y1 }] })
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x1 + ((x2 - x1) * i) / 8, y: y1 + ((y2 - y1) * i) / 8 }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
  } catch (e) { logs.push(`[probe] ${s}: ${e.message.split('\n')[0]}`) }
}
writeFileSync(`${OUT}/logs.txt`, logs.join('\n'))
console.log(logs.join('\n') || '(no errors)')
await browser.close()
