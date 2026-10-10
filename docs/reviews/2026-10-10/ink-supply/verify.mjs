import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const out = fileURLToPath(new URL('.', import.meta.url))
const scratch = 'F:/temp/codex/ink-supply-20261010'
await fs.mkdir(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true,
  executablePath: process.env.SW_INK_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
const errors = []
const checks = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
const state = async () => JSON.parse(await page.getByTestId('ink-state').textContent())
async function focusNode(id) {
  const node = page.locator(`.react-flow__node[data-id="${id}"]`)
  await node.locator('.bpn-head').click()
  await page.keyboard.press('f')
  await page.waitForFunction(id => {
    const n = document.querySelector(`.react-flow__node[data-id="${id}"]`), pane = document.querySelector('.react-flow')
    if (!n || !pane) return false
    const a = n.getBoundingClientRect(), b = pane.getBoundingClientRect()
    return a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right
  }, id)
  return node.locator('.ink-device')
}
try {
  await page.goto(process.env.SW_INK_QA_URL ?? 'http://127.0.0.1:5188/tests/fixtures/ink-world.html')
  await page.getByTestId('ink-state').waitFor()
  const calibration = await page.evaluate(async () => {
    const { Game } = await import('/src/core/economy/game.ts')
    const { executeTestCode } = await import('/src/content/testing/cheats.ts')
    const { addShape } = await import('/src/core/sigil/ops.ts')
    const { emptyDoc } = await import('/src/core/sigil/types.ts')
    const g = new Game()
    executeTestCode(g, 'whosyourdaddy')
    const graduated = Object.fromEntries(Object.entries(g.produce).map(([id, n]) => [id, n.toString()]))
    const source = g.state.blueprint.nodes.find(n => n.type === 'sigil' && g.productionShape(n.design)?.kind === 'generator').design
    const local = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
    const loop = g.createDesign('供给验收回环', local)
    g.saveDesign(loop, addShape(local, 'sub', { did: Number(loop.slice(1)), cx: 0, cy: 0, r: .3, rot: 0 }).doc)
    if (!g.state.inkWorld) throw Error('N0 entry failed')
    const strong = g.productionShape(source).economy.output.fire.toString()
    const simple = g.productionShape(loop).economy.output.fire.toString()
    return { graduated, retainedSource: source, strongGeometry: strong, simpleGeometry: simple,
      restarted: Object.fromEntries(Object.entries(g.produce).map(([id, n]) => [id, n.toString()])) }
  })
  if (errors.length) throw Error(errors.join('\n'))
  await fs.writeFile(out + 'calibration.json', JSON.stringify(calibration, null, 2))
  await page.getByRole('button', { name: '进入供给验收', exact: true }).click()
  await page.waitForFunction(() => {
    try { const s = JSON.parse(document.querySelector('[data-testid="ink-state"]').textContent); return s.n0 && s.devices.length === 4 } catch { return false }
  })
  const initial = await state()
  if (initial.raw < .99 || initial.raw > 1.01) throw Error(`Bad starter ink: ${initial.raw}`)
  const ids = await page.evaluate(async () => {
    const { game } = window.inkSupplyFixture
    return Object.fromEntries(['ink-source', 'ink-dyer', 'ink-mixer'].map(type => [type, game.state.blueprint.nodes.find(n => n.type === type).id]))
  })
  if (await page.locator('.ink-device .react-flow__handle.target').count() !== 4) throw Error('Ink input handles missing')
  checks.push({ case: 'entry-and-live-streams', ...initial })
  await page.screenshot({ path: out + 'supply-blueprint.png' })
  const before = initial.devices.find(d => d.id === ids['ink-dyer'])
  await page.getByRole('button', { name: '优化供给炎阵', exact: true }).click()
  await page.waitForFunction(id => {
    const s = JSON.parse(document.querySelector('[data-testid="ink-state"]').textContent)
    return Number(s.devices.find(d => d.id === id).capacity) > .014
  }, ids['ink-dyer'])
  const after = (await state()).devices.find(d => d.id === ids['ink-dyer'])
  if (!(Number(after.capacity) > Number(before.capacity) * 1.05)) throw Error('Drawing optimization did not raise processing speed')
  checks.push({ case: 'drawing-optimization', before, after })
  const fire = await focusNode(ids['ink-dyer'])
  await page.screenshot({ path: out + 'dyer-desktop.png' })
  await page.evaluate(async id => {
    const { game } = window.inkSupplyFixture
    game.setNodeCfg(id, { auto: 0 })
  }, ids['ink-mixer'])
  await fire.getByRole('checkbox').uncheck()
  await fire.getByRole('textbox', { name: '本批产量', exact: true }).fill('.1')
  const stock = await page.evaluate(() => window.inkSupplyFixture.game.state.res['ink.fire'].toNumber())
  await fire.getByRole('button', { name: '加入生产队列', exact: true }).click()
  const queued = await page.evaluate(async id => {
    const { game } = window.inkSupplyFixture
    return { remaining: game.state.blueprint.nodes.find(n => n.id === id).cfg.queued,
      ink: game.state.res['ink.fire'].toNumber(), raw: game.state.res['ink.raw'].toNumber() }
  }, ids['ink-dyer'])
  if (queued.remaining !== .1 || queued.ink !== stock) throw Error('Batch produced instantly')
  await page.evaluate(() => { window.inkSupplyFixture.game.simulate(1200) })
  const completed = await page.evaluate(async id => {
    const { game } = window.inkSupplyFixture
    return { remaining: game.state.blueprint.nodes.find(n => n.id === id).cfg.queued, ink: game.state.res['ink.fire'].toNumber() }
  }, ids['ink-dyer'])
  if (completed.remaining !== 0 || Math.abs(completed.ink - stock - .1) > 1e-8) throw Error(`Bad batch completion: ${JSON.stringify(completed)}`)
  checks.push({ case: 'queued-batch', stock, queued, completed })
  // Restored stock, orders, links and the one-time grant use the actual save API.
  const saveCheck = await page.evaluate(async () => {
    const { game, Game, exportSave, importSave } = window.inkSupplyFixture
    const restored = new Game(importSave(exportSave(game.state)))
    if (!restored.state.res['ink.raw'].eq(game.state.res['ink.raw'])) throw Error('Reload re-granted raw ink')
    if (JSON.stringify(restored.state.blueprint) !== JSON.stringify(game.state.blueprint)) throw Error('Graph did not round-trip')
    return { raw: restored.state.res['ink.raw'].toString(), links: restored.state.blueprint.links.length }
  })
  checks.push({ case: 'save-round-trip', ...saveCheck })
  await page.evaluate(async id => {
    const { game } = window.inkSupplyFixture
    game.setNodeCfg(id, { auto: 1 })
  }, ids['ink-dyer'])
  await page.locator('.react-flow__controls-fitview').click()
  const mixer = await focusNode(ids['ink-mixer'])
  await mixer.getByRole('checkbox').check()
  // Changing a mixer recipe retains its wire, but requires the new element.
  await mixer.locator('select').selectOption('thunder')
  await page.waitForFunction(() => [...document.querySelectorAll('.ink-device-limit')].some(e => e.textContent.includes('等待接入霆元素流')))
  checks.push({ case: 'secondary-element-gate', message: await mixer.getByRole('status').textContent() })
  await page.screenshot({ path: out + 'mixer-missing-element.png' })
  await mixer.locator('select').selectOption('steam')
  await page.evaluate(async () => {
    const useUI = window.inkSupplyFixture.ui
    useUI.setState({ toasts: [] })
    useUI.getState().setSettings({ locale: 'en-US', fontScale: 1.5 })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await mixer.locator('.bpn-head').click({ position: { x: 20, y: 12 } })
  await page.keyboard.press('f')
  await page.waitForFunction(() => document.documentElement.lang.startsWith('en'))
  await page.waitForFunction(id => {
    const n = document.querySelector(`.react-flow__node[data-id="${id}"]`), pane = document.querySelector('.react-flow')
    const a = n.getBoundingClientRect(), b = pane.getBoundingClientRect()
    return a.top >= b.top && a.bottom <= b.bottom && a.left >= b.left && a.right <= b.right
  }, ids['ink-mixer'])
  // Use the player's zoom/pan controls to keep the complete card above the
  // phone drawer, which overlays the lower portion of the blueprint canvas.
  await page.locator('.react-flow__controls-zoomout').click()
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const pan = await page.evaluate(id => {
    const a = document.querySelector(`.react-flow__node[data-id="${id}"]`).getBoundingClientRect()
    const b = document.querySelector('.react-flow').getBoundingClientRect()
    const bottom = document.querySelector('[data-sheet="bp"]').getBoundingClientRect().top
    return { y: (b.top + bottom) / 2, dy: (b.top + bottom - a.top - a.bottom) / 2 }
  }, ids['ink-mixer'])
  await page.mouse.move(30, pan.y)
  await page.mouse.down()
  await page.mouse.move(30, pan.y + pan.dy, { steps: 8 })
  await page.mouse.up()
  const mobile = await page.evaluate(id => {
    const card = document.querySelector(`.react-flow__node[data-id="${id}"] .ink-device`), select = card.querySelector('select')
    return { width: innerWidth, scroll: document.documentElement.scrollWidth, card: card.getBoundingClientRect().toJSON(),
      client: card.clientWidth, scrollWidth: card.scrollWidth, select: select.getBoundingClientRect().toJSON(),
      visibleTop: document.querySelector('.react-flow').getBoundingClientRect().top,
      visibleBottom: document.querySelector('[data-sheet="bp"]').getBoundingClientRect().top,
      lang: document.documentElement.lang, fontScale: getComputedStyle(document.documentElement).getPropertyValue('--font-scale') }
  }, ids['ink-mixer'])
  if (mobile.scroll > mobile.width || mobile.scrollWidth > mobile.client + 1 || mobile.card.left < 0 || mobile.card.right > mobile.width
    || mobile.card.top < mobile.visibleTop || mobile.card.bottom > mobile.visibleBottom) throw Error(`Mobile text overflow: ${JSON.stringify(mobile)}`)
  checks.push({ case: 'mobile-en-150', ...mobile })
  await page.screenshot({ path: out + 'mobile-en-150.png' })
  if (errors.length) throw Error(errors.join('\n'))
  await fs.writeFile(out + 'checks.json', JSON.stringify({ checks, errors }, null, 2))
  console.log(JSON.stringify({ checks, errors }, null, 2))
} catch (error) {
  await page.screenshot({ path: out + 'failure.png' })
  console.error(await page.evaluate(async () => {
    const { game } = window.inkSupplyFixture
    return { state: document.querySelector('[data-testid="ink-state"]')?.textContent,
      nodes: game.state.blueprint.nodes.map(n => ({ id: n.id, type: n.type, cfg: n.cfg })), errors: document.body.textContent.slice(-500) }
  }))
  throw error
} finally { await browser.close() }
