import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const out = fileURLToPath(new URL('.', import.meta.url))
const scratch = process.env.SW_INK_QA_TEMP ?? 'F:/temp/codex/ink-palette-20261010-1441'
await fs.mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true,
  executablePath: process.env.SW_INK_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.setDefaultTimeout(20000)
const errors = [], checks = []
page.on('pageerror', e => errors.push(String(e)))
const ids = ['steam', 'magma', 'thunder', 'dust']
const normalized = s => s.replace(/\s/g, '')
const state = async () => JSON.parse(await page.getByTestId('ink-analysis-state').textContent())
async function ready(name) {
  await page.waitForFunction(n => {
    const e = document.querySelector('[data-testid="ink-analysis-state"]')
    try { const s = JSON.parse(e?.textContent); return s.ready && s.design === n } catch { return false }
  }, name, { timeout: 30000 })
}
async function clearToasts() {
  await page.evaluate(async () => { const { useUI } = await import('/src/ui/store.ts'); useUI.setState({ toasts: [] }) })
}
try {
  const url = process.env.SW_INK_QA_URL ?? 'http://127.0.0.1:5188/tests/fixtures/ink-analysis.html?appearance&palette'
  await page.goto(url)
  await ready('基础四色')
  await page.getByRole('button', { name: '混合四色', exact: true }).click(); await ready('混合四色')
  await clearToasts()
  const before = (await state()).total
  const palette = await page.locator('.palette-check').evaluateAll(rows => rows.map(e => ({
    id: e.dataset.element, ...JSON.parse(e.dataset.palette),
    css: getComputedStyle(e.querySelector('.palette-css')).color,
    elementGlyph: getComputedStyle(e.querySelector('.palette-element .res-glyph')).color,
    inkGlyph: getComputedStyle(e.querySelector('.palette-ink .res-glyph')).color,
  })))
  for (const row of palette) {
    for (const key of ['ink', 'mixed', 'css', 'elementGlyph', 'inkGlyph'])
      if (normalized(row[key]) !== normalized(row.element)) throw Error(`${row.id}: ${key} disagrees with element color`)
    if (Math.abs(row.affinity - 1) > 1e-12) throw Error(`${row.id}: equal-parts mix lost affinity`)
  }
  checks.push({ case: 'palette', rows: palette })
  await page.screenshot({ path: out + 'palette-desktop.png' })
  await page.locator('[data-guide="ink-controls"]').click()
  const studioColors = []
  for (const id of ids) {
    await page.locator('.ink-controls .ink-choice select').selectOption(id)
    const color = await page.locator('.ink-controls .ink-color-mark .res-glyph').evaluate(e => getComputedStyle(e).color)
    if (normalized(color) !== normalized(palette.find(r => r.id === id).element)) throw Error(`Studio color mismatch: ${id}`)
    studioColors.push({ id, color })
  }
  checks.push({ case: 'studio-selection', rows: studioColors })
  await page.screenshot({ path: out + 'studio-dust.png' })
  await page.locator('.ink-head button').click()
  await page.getByRole('button', { name: '混合器预览', exact: true }).click()
  const mixerId = await page.locator('.palette-checks').getAttribute('data-mixer-id')
  const mixer = page.locator(`.react-flow__node[data-id="${mixerId}"] .ink-device`)
  await mixer.waitFor({ state: 'visible', timeout: 30000 })
  await mixer.locator('p').first().click()
  await page.keyboard.press('f')
  await page.waitForFunction(id => {
    const n = document.querySelector(`.react-flow__node[data-id="${id}"]`), flow = document.querySelector('.react-flow')
    if (!n || !flow) return false
    const a = n.getBoundingClientRect(), b = flow.getBoundingClientRect()
    return a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right
  }, mixerId, { timeout: 10000 })
  const mixerColors = []
  for (const id of ids) {
    await mixer.locator('.ink-choice select').selectOption(id)
    const color = await mixer.locator('.ink-color-mark .res-glyph').evaluate(e => getComputedStyle(e).color)
    if (normalized(color) !== normalized(palette.find(r => r.id === id).element)) throw Error(`Mixer color mismatch: ${id}`)
    mixerColors.push({ id, color })
  }
  checks.push({ case: 'mixer-selection', rows: mixerColors })
  await clearToasts()
  await page.screenshot({ path: out + 'mixer-desktop.png' })
  await page.getByRole('button', { name: '混合四色', exact: true }).click(); await ready('混合四色')
  const after = (await state()).total
  if (before !== after || before !== '14.432342426818568') throw Error(`Production changed: ${before} -> ${after}`)
  checks.push({ case: 'production', before, after })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '切换语言', exact: true }).click()
  await page.getByRole('button', { name: '切换大字体', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.lang.startsWith('en'))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await clearToasts()
  await page.locator('[data-guide="ink-controls"]').click()
  await page.locator('.ink-controls .ink-choice select').selectOption('thunder')
  const mobile = await page.evaluate(() => {
    const r = document.querySelector('.ink-controls').getBoundingClientRect()
    return { width: innerWidth, scrollWidth: document.documentElement.scrollWidth, lang: document.documentElement.lang,
      fontScale: getComputedStyle(document.documentElement).getPropertyValue('--font-scale'),
      popup: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      color: getComputedStyle(document.querySelector('.ink-controls .ink-color-mark .res-glyph')).color }
  })
  if (mobile.scrollWidth > mobile.width || mobile.popup.left < 0 || mobile.popup.right > mobile.width || mobile.popup.bottom > 844)
    throw Error(`Mobile overflow: ${JSON.stringify(mobile)}`)
  if (normalized(mobile.color) !== normalized(palette.find(r => r.id === 'thunder').element)) throw Error('Mobile color mismatch')
  checks.push({ case: 'mobile-en-150', ...mobile })
  await page.screenshot({ path: out + 'mobile-en-150.png' })
  if (errors.length) throw Error(errors.join('\n'))
  await fs.writeFile(out + 'checks.json', JSON.stringify({ checks, errors }, null, 2))
  console.log(JSON.stringify({ checks, errors }, null, 2))
} catch (error) {
  await page.screenshot({ path: out + 'failure.png' })
  console.error(await page.evaluate(() => ({
    flow: document.querySelector('.react-flow')?.getBoundingClientRect().toJSON(),
    nodes: Array.from(document.querySelectorAll('.react-flow__node')).map(e => ({ id: e.dataset.id, rect: e.getBoundingClientRect().toJSON() })),
  })))
  throw error
} finally { await browser.close() }
