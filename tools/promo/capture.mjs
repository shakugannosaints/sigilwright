// Records real gameplay scenes for the trailer: headed Chromium on Xvfb, grabbed with ffmpeg x11grab.
// Usage: DISPLAY=:99 node capture.mjs [scene ...]
import { chromium } from '/home/ubuntu/sigilwright/node_modules/playwright/index.mjs'
import { spawn } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

const URL = 'http://127.0.0.1:4173/'
const OUT = '/home/ubuntu/promo/clips'
mkdirSync(OUT, { recursive: true })
const SAVE = readFileSync(process.env.SAVE ?? '/tmp/inssave.txt', 'utf8')
const want = process.argv.slice(2)

const browser = await chromium.launch({
  headless: false, executablePath: '/usr/bin/chromium',
  env: { ...process.env, DISPLAY: process.env.DISPLAY ?? ':99', LANGUAGE: 'zh_CN', LANG: 'zh_CN.UTF-8', LC_ALL: 'zh_CN.UTF-8' },
  args: ['--window-size=1920,1300', '--lang=zh-CN', '--disable-features=Translate,TranslateUI', '--disable-translate', '--window-position=0,0', '--force-device-scale-factor=1', '--hide-scrollbars',
    '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-infobars', '--no-first-run'],
})
const ctx = await browser.newContext({ viewport: null })
await ctx.addInitScript(s => {
  if (!sessionStorage.getItem('promo-save')) { localStorage.setItem('sigilwright.save.v1', s); sessionStorage.setItem('promo-save', '1') }
  new MutationObserver((_, o) => { if (document.head) { const m = document.createElement('meta'); m.name = 'google'; m.content = 'notranslate'; document.head.prepend(m); o.disconnect() } }).observe(document, { childList: true, subtree: true })
  // A restrained gold cursor (synthetic input moves no OS pointer).
  addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style')
    st.textContent = `*{cursor:none!important}#pc{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border:1.5px solid rgba(232,196,122,.95);border-radius:50%;pointer-events:none;z-index:2147483647;box-shadow:0 0 10px rgba(232,196,122,.35);transition:transform .12s ease,opacity .3s;opacity:0}#pc::after{content:'';position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;background:#f3dca6;border-radius:50%}#pc.dn{transform:scale(.72)}`
    document.head.appendChild(st)
    const c = document.createElement('div'); c.id = 'pc'; document.body.appendChild(c)
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; c.style.opacity = '1' }, true)
    addEventListener('mousedown', () => c.classList.add('dn'), true)
    addEventListener('mouseup', () => c.classList.remove('dn'), true)
  })
}, SAVE)
const page = await ctx.newPage()
await page.goto('about:blank')
// Size the window so the page viewport is exactly 1920×1080, then grab below the browser bar.
let TOP = await page.evaluate(() => outerHeight - innerHeight)
{
  const cdp = await ctx.newCDPSession(page)
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: 0, top: 0, width: 1920, height: 1080 + TOP } })
  await page.waitForTimeout(400)
  const dims = await page.evaluate(() => [innerWidth, innerHeight, outerHeight - innerHeight])
  TOP = dims[2]; console.log('viewport', dims)
}
const wait = ms => page.waitForTimeout(ms)
let mx = 960, my = 540
const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
async function glide(x, y, ms = 600) {
  const n = Math.max(2, Math.round(ms / 16)), x0 = mx, y0 = my
  for (let i = 1; i <= n; i++) { const k = ease(i / n); await page.mouse.move(x0 + (x - x0) * k, y0 + (y - y0) * k); await wait(14) }
  mx = x; my = y
}
async function drag(x0, y0, x1, y1, ms = 700) {
  await glide(x0, y0, 450); await page.mouse.down(); await wait(80); await glide(x1, y1, ms); await wait(120); await page.mouse.up()
}
async function center(sel) {
  const b = await page.locator(sel).first().boundingBox()
  return b ? [b.x + b.width / 2, b.y + b.height / 2] : null
}
async function clickSel(sel, ms = 500) { const c = await center(sel); if (!c) { console.log('missing', sel); return } await glide(c[0], c[1], ms); await wait(90); await page.mouse.down(); await wait(70); await page.mouse.up() }
async function clickText(txt, ms = 500, exact = false) {
  const loc = page.getByText(txt, { exact }).first()
  await loc.scrollIntoViewIfNeeded().catch(() => {}); await wait(150)
  const b = await loc.boundingBox()
  if (!b) { console.log('missing text', txt); return }
  await glide(b.x + b.width / 2, b.y + b.height / 2, ms); await wait(90); await page.mouse.down(); await wait(70); await page.mouse.up()
}
async function ward() {
  return page.evaluate(() => {
    const c = [...document.querySelectorAll('.studio-stage svg circle')].find(e => e.getAttribute('r') === '1' && (e.getAttribute('stroke') ?? '').includes('gold'))
    const r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, R: r.width / 2 }
  })
}

function record(name) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'x11grab', '-video_size', '1920x1080', '-framerate', '30', '-draw_mouse', '0', '-i', `${process.env.DISPLAY ?? ':99'}.0+0,${TOP}`,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', `${OUT}/${name}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
  return () => new Promise(res => { ff.on('close', res); ff.stdin.write('q') })
}
async function enterGame() {
  await page.goto(URL, { waitUntil: 'networkidle' }); await wait(1500)
  await page.getByText('继续', { exact: false }).first().click().catch(() => {}); await wait(1600)
  await page.getByText('收下').first().click({ timeout: 1500 }).catch(() => {}); await wait(500)
  await page.keyboard.press('Escape').catch(() => {})
}
async function go(view) { await clickSel(`[data-guide="nav-${view}"]`, 500); await wait(900) }
async function openDesign(name) {
  await clickSel('.studio-top .design-menu button', 450); await wait(450)
  await clickText(name, 450, true); await wait(700)
  await glide(1500, 980, 300)
}

const scenes = {
  async title() {
    await page.goto('about:blank'); await page.evaluate(() => document.body.style.background = '#070912')
    const stop = record('title')
    await page.goto(URL, { waitUntil: 'load' })
    await wait(7000)
    await stop()
  },
  async draw() {
    await enterGame(); await go('studio')
    await clickSel('.studio-top .design-menu button', 300); await wait(300); await clickText('新建阵图', 300); await wait(900)
    await glide(1300, 700, 200)
    const w = await ward()
    const stop = record('draw')
    await wait(500)
    await clickSel('[data-tool="tri"]', 600); await wait(250)
    await drag(w.x, w.y, w.x, w.y - w.R, 900); await wait(900)
    await clickSel('[data-tool="circle"]', 600); await wait(250)
    await drag(w.x, w.y, w.x + w.R * 0.5, w.y, 800); await wait(900)
    await clickSel('[data-tool="tri"]', 600); await wait(250)
    await drag(w.x, w.y, w.x, w.y + w.R * 0.5, 800); await wait(900)
    await clickSel('[data-tool="hex"]', 600); await wait(250)
    await drag(w.x, w.y, w.x + w.R * 0.5, w.y, 800); await wait(1200)
    await glide(w.x + w.R * 1.6, w.y + w.R * 0.9, 600); await wait(800)
    await stop()
    // keep the doc for the rite scene
    await clickSel('[data-guide="save"]', 300); await wait(600)
  },
  async rite() {
    await enterGame(); await go('studio'); await openDesign('sim'); await wait(500)
    const stop = record('rite')
    await wait(400)
    await clickSel('[data-guide="inscription"]', 600); await wait(500)
    await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace'); await wait(400)
    await page.keyboard.type('Sigilwright 法阵工学', { delay: 160 }); await wait(900)
    await page.keyboard.press('Escape'); await wait(300)
    await clickSel('[data-guide="save"]', 600); await wait(3800)
    await stop()
  },
  async blueprint() {
    await enterGame(); await go('blueprint'); await wait(800)
    await glide(820, 440, 200)
    const stop = record('blueprint')
    await wait(400)
    for (let i = 0; i < 26; i++) { await page.mouse.wheel(0, -60); await wait(90) }
    await wait(500)
    await page.mouse.down()
    const n = 160
    for (let i = 1; i <= n; i++) { const k = ease(i / n); await page.mouse.move(820 + 240 * k, 440 + 60 * k); await wait(16) }
    await page.mouse.up(); await wait(1500)
    await stop()
  },
  async views() {
    await enterGame(); await go('ley'); await wait(1200)
    for (const v of ['ley', 'codex', 'album', 'stars']) {
      if (v !== 'ley') { await go(v); await wait(600) }
      if (v === 'codex') { await clickText('图谱', 300, true); await wait(800) }
      await glide(1700, 1000, 200)
      const stop = record(`v-${v}`)
      await wait(3600)
      await stop()
    }
  },
  async montage() {
    await enterGame(); await go('studio')
    for (const d of ['alb-C12H', 'alb-RL12', 'alb-SP5', 'alb-YAN', 'alb-RN12', 'sim']) {
      await openDesign(d); await wait(900)
      const stop = record(`m-${d}`)
      await wait(2600)
      await stop()
    }
  },
}

for (const [k, f] of Object.entries(scenes)) {
  if (want.length && !want.includes(k)) continue
  console.log('scene', k); await f().catch(e => console.log('ERR', k, e.message))
}
await browser.close()
