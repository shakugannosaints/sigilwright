// node tools/nocturne/capture.mjs [studio|blueprint|stars] [--uhd] [--preview]
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const views = ['studio', 'blueprint', 'stars']
const args = process.argv.slice(2)
const preview = args.includes('--preview')
const uhd = args.includes('--uhd')
const output = path.resolve('shots/nocturne', uhd ? 'uhd' : '.')
const server = await createServer({ server: { host: '127.0.0.1', port: 4396, strictPort: false, hmr: false, watch: null } })
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', args: ['--mute-audio'] })

async function draw(page, t) {
  if (t > 33) return
  if (t === 16) return page.mouse.up()
  if (t === 17) return
  if (t === 0 || t === 18) {
    await page.mouse.move(...await page.evaluate(() => window.scene.pen()))
    await page.mouse.down()
  }
  await page.mouse.move(...await page.evaluate(t => window.scene.pen(t), t))
  if (t === 33) {
    await page.mouse.up()
    await page.mouse.move(1, 1)
  }
}

async function wire(page, t) {
  const starts = [4, 22, 42, 54, 68, 80, 95, 112]
  const index = starts.findLastIndex(at => t >= at)
  if (index < 0) return
  const n = [15, 15, 10, 10, 10, 10, 14, 16][index]
  const f = t - starts[index]
  if (f > n) return
  const [[x, y], [x2, y2]] = await page.evaluate(i => window.scene.endpoints(i), index)
  const u = (1 - Math.cos(f * Math.PI / n)) / 2
  await page.mouse.move(x + (x2 - x) * u, y + (y2 - y) * u + Math.sin(u * Math.PI) * (index % 2 ? 22 : -22))
  if (!f) await page.mouse.down()
  if (f === n) {
    await page.mouse.up()
    await page.mouse.move(1, 1)
    assert.equal(await page.evaluate(() => window.__sw.game.state.blueprint.links.length), 3 + index)
  }
}

async function capture(view) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: uhd ? 2 : 4 / 3,
    locale: 'zh-CN',
  })
  const errors = []
  page.on('pageerror', error => { console.error(error); errors.push(error) })
  page.on('console', msg => { if (['log', 'error'].includes(msg.type())) console.log(view, msg.text()) })
  await page.addInitScript(() => {
    localStorage.setItem('sigilwright.settings.v1', JSON.stringify({
      music: 0, sfx: 0, geometrySound: false, guide: false, performanceWarnings: false, layout: 'desktop',
    }))
  })
  const folder = path.join(output, view)
  await mkdir(folder, { recursive: true })
  try {
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => window.__sw?.canPlaySave() && document.querySelector('.ts-go'))
    await page.evaluate(async view => {
      window.scene = await import('/tools/nocturne/capture-scene.mjs')
      window.scene.prepare(view)
    }, view)
    await page.locator('.view.' + view).first().waitFor()
    await page.waitForFunction(view => window.scene.ready(view), view)
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1100)
    const end = view === 'stars' ? 95 : 143
    for (let t = 0; t <= end; t++) {
      await page.evaluate(([view, t]) => window.scene.step(view, t), [view, t])
      if (view === 'studio') await draw(page, t)
      if (view === 'blueprint') await wire(page, t)
      await page.waitForFunction(view => window.scene.ready(view), view)
      await page.evaluate(t => window.scene.sample(t), t)
      if (preview && t % 18 && t !== end) continue
      const file = String(t).padStart(4, '0') + '.jpg'
      const dest = preview ? path.join(output, view + (t === end ? '-preview.jpg' : '-' + file)) : path.join(folder, file)
      await page.screenshot({ path: dest, quality: 100 })
      if (t % 36 === 0 || t === end) console.log(view, file)
    }
    if (errors.length) throw errors[0]
  } catch (error) {
    await page.screenshot({ path: path.join(output, view + '-error.jpg') })
    throw error
  } finally {
    await page.close()
  }
}

try {
  await server.listen()
  for (const view of views) {
    if (!args.some(v => views.includes(v)) || args.includes(view)) await capture(view)
  }
} finally {
  await browser.close()
  await server.close()
}
