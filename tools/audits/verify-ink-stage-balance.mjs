/** Price-display acceptance in the actual App, with isolated fixture funds. */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve(process.argv[2] ?? 'docs/reviews/2026-10-11/ink-stage-balance')
const scratch = 'F:/temp/codex/ink-stage-balance/browser'
mkdirSync(out, { recursive: true }); mkdirSync(scratch, { recursive: true })
process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ headless: true,
  executablePath: process.env.SW_INK_QA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const checks = [], errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.SW_INK_QA_URL ?? 'http://127.0.0.1:3022/tests/fixtures/ink-spatial.html')
  await page.waitForFunction(() => window.inkSpatialFixture?.game, undefined, { timeout: 60000 })
  await page.evaluate(() => {
    const { game: g, ui } = window.inkSpatialFixture, Decimal = g.state.res.mana.constructor
    g.state.familiars = Object.fromEntries(Object.keys(g.state.familiars).map(id => [id, false]))
    for (const n of g.state.blueprint.nodes) if (n.type === 'ink-dyer' || n.type === 'ink-mixer') g.setNodeCfg(n.id, { auto: 0 })
    g.state.research = g.state.research.filter(id => id !== 'r.ink.power' && id !== 'r.ink.multicentre')
    delete g.state.researchLv['r.ink.power']; delete g.state.researchLv['r.ink.multicentre']
    for (const id of ['fire', 'earth', 'water', 'wind']) g.state.res[`ink.${id}`] = new Decimal(id === 'fire' ? 8 : 0)
    g.invalidate(); g.bus.emit('change', undefined)
    ui.getState().focusCodex('r.ink.power')
  })
  const buy = page.locator('[data-research="r.ink.power"]')
  await buy.waitFor()
  for (const [level, color, nextCost] of [[0, 'fire', 11], [1, 'earth', 14], [2, 'water', 18]]) {
    if (level) await page.evaluate(({ color, level }) => {
      const { game: g } = window.inkSpatialFixture
      g.state.res[`ink.${color}`] = new g.state.res.mana.constructor(level === 1 ? 11 : 14)
      g.invalidate(); g.bus.emit('change', undefined)
    }, { color, level })
    await page.waitForFunction(() => !document.querySelector('[data-research="r.ink.power"]').disabled)
    const before = await page.evaluate(() => {
      const { game: g } = window.inkSpatialFixture
      return { bill: Object.fromEntries(Object.entries(g.researchCost('r.ink.power')).map(([k, v]) => [k, v.toString()])),
        rows: [...document.querySelectorAll('.cx-detail .cx-costs-row:not(.head)')].map(el => el.textContent) }
    })
    await buy.click()
    await page.waitForFunction(level => window.inkSpatialFixture.game.researchLevel('r.ink.power') === level + 1, level)
    const after = await page.evaluate(color => {
      const { game: g } = window.inkSpatialFixture
      return { held: g.state.res[`ink.${color}`].toString(), bill: Object.fromEntries(Object.entries(g.researchCost('r.ink.power')).map(([k, v]) => [k, v.toString()])) }
    }, color)
    assert.equal(after.held, '0')
    assert.equal(Object.entries(after.bill).find(([id]) => id.startsWith('ink.'))[1], String(nextCost))
    checks.push({ case: `actual rotating payment ${level + 1}`, before, after })
  }
  for (const locale of ['zh-CN', 'en-US']) {
    await page.setViewportSize({ width: 1440, height: 1100 })
    await page.evaluate(locale => {
      const f = window.inkSpatialFixture
      f.ui.getState().setSettings({ locale, fontScale: 1.5 })
      f.ui.getState().focusCodex('r.ink.multicentre')
    }, locale)
    await page.locator('[data-research="r.ink.multicentre"]').waitFor()
    const rows = await page.locator('.cx-detail .cx-costs-row:not(.head)').allTextContents()
    assert.equal(rows.filter(row => /1[.,]?8(?:e4|0(?:[.,]?00)?)/.test(row.replaceAll(' ', ''))).length, 4, JSON.stringify(rows))
    const geometry = await page.locator('.cx-node').evaluateAll(nodes => nodes.map(node => {
      const a = node.getBoundingClientRect(), costs = node.querySelector('.cx-cost')?.getBoundingClientRect()
      return { id: node.dataset.guide, bottom: a.bottom, costBottom: costs?.bottom, right: a.right, costRight: costs?.right }
    }))
    assert.ok(geometry.every(row => !row.costBottom || row.costBottom <= row.bottom + 1))
    assert.ok(geometry.every(row => !row.costRight || row.costRight <= row.right + 1))
    checks.push({ case: `large-font research ${locale}`, rows, geometry })
    await page.screenshot({ path: resolve(out, `research-${locale}.png`) })
    await page.evaluate(() => window.inkSpatialFixture.ui.getState().focusCodex('wiki:ink-production'))
    await page.locator('[data-wiki-entry="ink-production"]').click()
    await page.locator('#wiki-ink-production-budget').waitFor()
    const body = await page.locator('#calculation-ink-production').innerText()
    assert.match(body, /\(1\s*\/\s*Y₁\s*\+\s*1\s*\/\s*Y₂\)\s*\/\s*\(2\s*×\s*Y/)
    assert.ok(!/wiki\.ink-production|\{\{/.test(body))
    checks.push({ case: `native production budget WIKI ${locale}`, body })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('#wiki-ink-production-budget').scrollIntoViewIfNeeded()
    const bounds = await page.locator('.wiki-reader').evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth }))
    assert.ok(bounds.content <= bounds.width + 1, JSON.stringify(bounds))
    checks.push({ case: `mobile WIKI ${locale}`, ...bounds })
    await page.screenshot({ path: resolve(out, `wiki-mobile-${locale}.png`) })
  }
  assert.deepEqual(errors, [])
  writeFileSync(resolve(out, 'browser.json'), JSON.stringify({ checks, errors,
    limitation: 'In-memory App fixture supplies funds. Verifies displayed current bills, real purchase deductions, two locales and mobile WIKI; not production pacing.' }, null, 2) + '\n')
  console.log(JSON.stringify({ checks: checks.length, errors }))
} finally { await browser.close() }
