// Measures the browser's total CPU (all processes: renderer, GPU/raster, browser) and main-thread task
// time per view while idle on screen. Usage: PERF_SAVE=/tmp/inssave.txt node scripts/perf_probe.mjs [url]
import { chromium } from 'playwright'
import { readFileSync, readdirSync } from 'node:fs'

const URL = process.argv[2] ?? 'http://127.0.0.1:3000/'
const SAVE = readFileSync(process.env.PERF_SAVE ?? '/tmp/inssave.txt', 'utf8')
const WINDOW = Number(process.env.PERF_WINDOW ?? 6000)
const SETTINGS = process.env.PERF_SETTINGS // optional JSON merged into settings

function tree(root) {
  const kids = new Map()
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue
    try { const st = readFileSync(`/proc/${d}/stat`, 'utf8'); const ppid = Number(st.slice(st.lastIndexOf(')') + 2).split(' ')[1]); (kids.get(ppid) ?? kids.set(ppid, []).get(ppid)).push(Number(d)) } catch { /* gone */ }
  }
  const out = [], q = [root]
  while (q.length) { const p = q.pop(); out.push(p); q.push(...(kids.get(p) ?? [])) }
  return out
}
function cpu(root) {
  let t = 0
  for (const p of tree(root).filter(x => x !== root)) {
    try { const st = readFileSync(`/proc/${p}/stat`, 'utf8'); const f = st.slice(st.lastIndexOf(')') + 2).split(' '); t += Number(f[11]) + Number(f[12]) } catch { /* gone */ }
  }
  return t / 100 // seconds
}

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--enable-gpu-rasterization'] })
const pid = process.pid
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
await ctx.addInitScript(([s, set]) => {
  if (!sessionStorage.getItem('pp')) {
    localStorage.setItem('sigilwright.save.v1', s)
    if (set) { const k = 'sigilwright.settings.v1'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), ...JSON.parse(set) })) }
    sessionStorage.setItem('pp', '1')
  }
}, [SAVE, SETTINGS ?? null])
if (process.env.PERF_CSS) await ctx.addInitScript(css => addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st) }), process.env.PERF_CSS)
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
await cdp.send('Performance.enable')
const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
await page.goto(URL, { waitUntil: 'networkidle' }); await page.waitForTimeout(1500)
await page.getByText('继续').first().click().catch(() => {}); await page.waitForTimeout(1500)
await page.getByText('收下').first().click({ timeout: 1500 }).catch(() => {})

async function measure(label) {
  await page.waitForTimeout(Number(process.env.PERF_SETTLE ?? 1500))
  const c0 = cpu(pid), m0 = await metric()
  await page.waitForTimeout(WINDOW)
  const c1 = cpu(pid), m1 = await metric()
  const s = WINDOW / 1000
  const r = x => (x / s * 100).toFixed(0).padStart(4) + '%'
  console.log(`${label.padEnd(10)} cpu ${r(c1 - c0)}  main ${r(m1.TaskDuration - m0.TaskDuration)}  script ${r(m1.ScriptDuration - m0.ScriptDuration)}  style ${r(m1.RecalcStyleDuration - m0.RecalcStyleDuration)}  layout ${r(m1.LayoutDuration - m0.LayoutDuration)}`)
}
for (const v of (process.env.PERF_VIEWS ?? 'blueprint,studio,ley,codex,album,stars').split(',')) {
  const b = page.locator(`[data-guide="nav-${v}"]`).first()
  if (await b.count()) { await b.click(); await measure(v) }
}
if (process.env.PERF_DESIGN) {
  await page.locator('[data-guide="nav-studio"]').first().click(); await page.waitForTimeout(500)
  await page.locator('.studio-top .design-menu button').first().click(); await page.waitForTimeout(300)
  const it = page.getByText(process.env.PERF_DESIGN, { exact: true }).first(); await it.scrollIntoViewIfNeeded(); await it.click()
  await measure('studio*')
}
await browser.close()
