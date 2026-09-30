// Local UI probe: loads the dev server, runs a scripted walkthrough, captures screenshots + console errors.
// Usage: node scripts/probe.mjs [steps...]   (outputs to /tmp/probe/)
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'

const URL = process.env.PROBE_URL ?? 'http://127.0.0.1:3000/'
const OUT = '/tmp/probe'
mkdirSync(OUT, { recursive: true })
const steps = process.argv.slice(2)

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const logs = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack ?? ''}`))
if (process.env.PROBE_SAVE) await page.addInitScript(s => { if (!sessionStorage.getItem('probe-save')) { localStorage.setItem('sigilwright.save.v1', s); sessionStorage.setItem('probe-save', '1') } }, process.env.PROBE_SAVE)
if (process.env.PROBE_FRESH) await page.addInitScript(() => { if (!sessionStorage.getItem('probe-init')) { localStorage.clear(); sessionStorage.setItem('probe-init', '1') } })
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForTimeout(800)

let n = 0
const shot = async name => { await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, '0')}-${name}.png` }) }
for (const s of steps) {
  const [cmd, ...rest] = s.split(':')
  const arg = rest.join(':')
  if (cmd === 'shot') await shot(arg || 'view')
  else if (cmd === 'wait') await page.waitForTimeout(Number(arg))
  else if (cmd === 'click') await page.click(arg, { timeout: 4000 }).catch(e => logs.push(`[probe] click ${arg}: ${e.message.split('\n')[0]}`))
  else if (cmd === 'text') await page.getByText(arg, { exact: false }).first().click({ timeout: 4000 }).catch(e => logs.push(`[probe] text ${arg}: ${e.message.split('\n')[0]}`))
  else if (cmd === 'dnd') { const [src, dst] = arg.split('|'); await page.dragAndDrop(src, dst, { timeout: 4000 }).catch(e => logs.push(`[probe] dnd ${arg}: ${e.message.split('\n')[0]}`)) }
  else if (cmd === 'dbl') await page.dblclick(arg, { timeout: 4000 }).catch(e => logs.push(`[probe] dbl ${arg}: ${e.message.split('\n')[0]}`))
  else if (cmd === 'key') await page.keyboard.press(arg)
  else if (cmd === 'type') await page.keyboard.type(arg)
  else if (cmd === 'drag') {
    // drag:x1,y1,x2,y2
    const [x1, y1, x2, y2] = arg.split(',').map(Number)
    await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 6 }); await page.mouse.move(x2, y2, { steps: 6 }); await page.mouse.up()
  } else if (cmd === 'move') { const [x, y] = arg.split(',').map(Number); await page.mouse.move(x, y, { steps: 4 }) }
  else if (cmd === 'down') { const [x, y] = arg.split(',').map(Number); await page.mouse.move(x, y); await page.mouse.down() }
  else if (cmd === 'up') await page.mouse.up()
  else if (cmd === 'rclick') { const [x, y] = arg.split(',').map(Number); await page.mouse.click(x, y, { button: 'right' }) }
  else if (cmd === 'rdrag') { const [x1, y1, x2, y2] = arg.split(',').map(Number); await page.mouse.move(x1, y1); await page.mouse.down({ button: 'right' }); await page.mouse.move(x2, y2, { steps: 8 }); await page.mouse.up({ button: 'right' }) }
  else if (cmd === 'mclick') { const [x, y] = arg.split(',').map(Number); await page.mouse.click(x, y) }
  else if (cmd === 'eval') { const r = await page.evaluate(arg).catch(e => `ERR ${e.message}`); logs.push(`[eval] ${JSON.stringify(r)?.slice(0, Number(process.env.PROBE_EVAL_MAX ?? 1500))}`) }
  else if (cmd === 'hover') await page.hover(arg, { timeout: 4000 }).catch(e => logs.push(`[probe] hover ${arg}: ${e.message.split('\n')[0]}`))
}
if (!steps.length) await shot('initial')
writeFileSync(`${OUT}/logs.txt`, logs.join('\n'))
console.log(logs.length ? logs.join('\n') : 'no console errors')
await browser.close()
