import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const out = fileURLToPath(new URL('.', import.meta.url))
const scratch = process.env.SW_INK_QA_TEMP ?? 'F:/temp/codex/ink-appearance-20261010-1348'
await fs.mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true,
  executablePath: process.env.SW_INK_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
const errors = [], checks = []
page.on('pageerror', e => errors.push(String(e)))
const state = async () => JSON.parse(await page.getByTestId('ink-analysis-state').textContent())
async function ready(name) {
  await page.waitForFunction(n => {
    const e = document.querySelector('[data-testid="ink-analysis-state"]')
    if (!e) return false
    try { const s = JSON.parse(e.textContent); return s.ready === true && s.design === n } catch { return false }
  }, name, { timeout: 30000 })
}
try {
  await page.goto('http://127.0.0.1:5187/tests/fixtures/ink-analysis.html?appearance')
  await ready('基础四色')
  await page.screenshot({ path: out + 'base-desktop.png' })
  checks.push({ case: 'base', state: await state(), layers: await page.locator('[data-ink-overlay] path').count() })
  await page.getByRole('button', { name: '混合四色', exact: true }).click(); await ready('混合四色')
  await page.screenshot({ path: out + 'mixed-desktop.png' })
  await page.getByRole('button', { name: '生成PNG预览', exact: true }).click()
  await page.getByTestId('ink-export-image').waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('[data-testid="ink-export-image"]')?.naturalWidth === 768)
  const exported = JSON.parse(await page.getByTestId('ink-export-state').textContent())
  if (exported.before !== exported.after) throw new Error('Export changed production')
  const href = await page.getByTestId('ink-export-image').getAttribute('src')
  await fs.writeFile(out + 'mixed-export.png', Buffer.from(href.slice(href.indexOf(',') + 1), 'base64'))
  const pixels = await page.getByTestId('ink-export-image').evaluate(img => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let opaque = 0, blue = 0, green = 0, neutral = 0
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 50) {
      opaque++
      if (d[i + 2] > d[i] * 1.1) blue++
      if (d[i + 1] > d[i] + 10) green++
      if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 30) neutral++
    }
    return { width: c.width, height: c.height, opaque, blue, green, neutral }
  })
  if (!pixels.blue || !pixels.green || !pixels.neutral) throw new Error('Mixed export lost pigment colors')
  checks.push({ case: 'PNG', ...exported, pixels })
  await page.getByRole('button', { name: '关闭PNG预览', exact: true }).click()
  await page.getByRole('button', { name: '密集彩墨', exact: true }).click(); await ready('密集彩墨')
  await page.locator('[data-nested-renderer="studio-worker"][data-state="ready"]').waitFor({ timeout: 30000 })
  await page.screenshot({ path: out + 'dense-desktop.png' })
  const dense = await page.locator('[data-nested-renderer="studio-worker"]').evaluate(e => ({
    state: e.getAttribute('data-state'), paths: +e.getAttribute('data-paint-paths'),
    compiled: +e.getAttribute('data-compiled-paths'), ms: +e.getAttribute('data-paint-ms'),
  }))
  const overlay = await page.locator('[data-ink-overlay] path').count()
  if (overlay !== 0) throw new Error('Dense pigment drawn twice')
  checks.push({ case: 'dense', ...dense, overlay })
  const point = await page.locator('[data-studio-layer="geometry"] circle[r="1"]').evaluate(e => {
    const c = e.getScreenCTM(); return { x: c.e + c.a * .18, y: c.f }
  })
  await page.mouse.click(point.x, point.y)
  await page.waitForFunction(() => document.querySelectorAll('[data-ink-overlay] path').length > 0)
  await page.waitForFunction(paths => +document.querySelector('[data-nested-renderer="studio-worker"]')?.getAttribute('data-paint-paths') < paths, dense.paths)
  checks.push({ case: 'selected', overlay: await page.locator('[data-ink-overlay] path').count(),
    workerPaths: await page.locator('[data-nested-renderer="studio-worker"]').getAttribute('data-paint-paths') })
  await page.screenshot({ path: out + 'dense-selected.png' })
  await page.getByRole('button', { name: '密集子阵', exact: true }).click(); await ready('密集彩墨子阵')
  await page.locator('[data-nested-renderer="worker"][data-state="ready"]').waitFor({ timeout: 30000 })
  await page.screenshot({ path: out + 'nested-desktop.png' })
  checks.push({ case: 'nested', renderer: await page.locator('[data-nested-renderer="worker"]').evaluate(e => ({
    paths: +e.getAttribute('data-paint-paths'), ms: +e.getAttribute('data-paint-ms'),
  })) })
  await page.getByRole('button', { name: '无色阵', exact: true }).click(); await ready('无色阵')
  if (await page.locator('[data-ink-overlay] path').count()) throw new Error('Plain drawing gained pigment')
  checks.push({ case: 'plain', layers: 0 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '基础四色', exact: true }).click(); await ready('基础四色')
  await page.getByRole('button', { name: '切换语言', exact: true }).click()
  await page.getByRole('button', { name: '切换大字体', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang.startsWith('en'))
  await page.screenshot({ path: out + 'mobile-en-150.png' })
  const mobile = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, lang: document.documentElement.lang }))
  if (mobile.scrollWidth > mobile.width) throw new Error('Mobile viewport overflows')
  checks.push({ case: 'mobile', ...mobile })
  if (errors.length) throw new Error(errors.join('\n'))
  await fs.writeFile(out + 'checks.json', JSON.stringify({ checks, errors }, null, 2))
  console.log(JSON.stringify({ checks, errors }, null, 2))
} finally { await browser.close() }
