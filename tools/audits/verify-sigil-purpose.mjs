/** Real App/Worker acceptance of persistent amplifier/processing purpose. */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve(process.argv[2] ?? 'F:/temp/codex/sigil-purpose/browser')
const url = process.env.SIGIL_PURPOSE_URL ?? 'http://127.0.0.1:3022/tests/fixtures/sigil-purpose.html'
mkdirSync(out, { recursive: true })
const scratch = resolve('F:/temp/codex/sigil-purpose/browser-runtime')
mkdirSync(scratch, { recursive: true }); process.env.TEMP = scratch; process.env.TMP = scratch
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const errors = [], checks = [], workers = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
  page.on('pageerror', e => errors.push(e.message))
  page.on('worker', w => workers.push(w.url()))
  await page.goto(url, { waitUntil: 'networkidle' })
  const ready = async () => {
    await page.waitForTimeout(150)
    await page.waitForFunction(() => {
      const f = window.sigilPurposeFixture, s = f?.studio.getState()
      const r = f?.report()
      return s?.solveReady && r?.draftKind && (r.draftKind === 'generator' ||
        r.draftKind === (r.switchable && s.doc.purpose === 'processing' ? 'processing' : 'amplifier'))
    })
  }
  const report = () => page.evaluate(() => window.sigilPurposeFixture.report())
  const save = async () => {
    await page.locator('[data-guide="save"]').click()
    await page.waitForFunction(() => window.sigilPurposeFixture.ui.getState().modal?.kind === 'confirm')
    await page.locator('[role="dialog"]').getByRole('button', { name: '保存', exact: true }).click()
    await page.waitForFunction(() => !window.sigilPurposeFixture.ui.getState().modal)
    await ready()
  }
  await ready()
  let original = await report()
  assert.equal(original.savedKind, 'amplifier'); assert.ok(Number(original.rate) > 0)
  assert.equal(await page.locator('[data-sigil-purpose]').count(), 0)
  checks.push({ case: 'interwoven old amplifier stays an amplifier; no control before research', ...original })
  await page.locator('[data-purpose-unlock]').click(); await ready()
  // The research also opens color/geometry bonuses: compare purposes under
  // the same researched context, not against the pre-research income.
  original = await report()
  await page.locator('button[data-sigil-purpose="amplifier"]').waitFor()
  await page.screenshot({ path: out + '/desktop-amplifier.png' })
  await page.locator('[data-sigil-purpose]').hover(); await page.waitForTimeout(500)
  assert.equal(await page.locator('[data-sigil-purpose]').getAttribute('title'), null)
  assert.equal(await page.locator('[role="tooltip"]').count(), 0)
  await page.locator('[data-sigil-purpose]').click(); await ready()
  const draft = await report()
  assert.equal(draft.draftPurpose, 'processing'); assert.equal(draft.savedKind, 'amplifier')
  assert.equal(draft.rate, original.rate); assert.deepEqual(draft.inks, original.inks)
  assert.ok((await page.locator('[data-processing-factor]').innerText()) !== '×0')
  await page.screenshot({ path: out + '/desktop-processing.png' })
  await page.keyboard.press('Control+z'); await ready()
  assert.equal((await report()).draftKind, 'amplifier')
  await page.keyboard.press('Control+y'); await ready()
  assert.equal((await report()).draftKind, 'processing')
  // Native button activation must not also trigger studio keyboard commands.
  await page.locator('[data-sigil-purpose]').focus(); await page.keyboard.press('Space'); await ready()
  assert.equal((await report()).draftKind, 'amplifier')
  await page.locator('[data-sigil-purpose]').focus(); await page.keyboard.press('Enter'); await ready()
  assert.equal((await report()).draftKind, 'processing')
  checks.push({ case: 'click, undo, redo and keyboard switching retain pigment; unsaved use leaves blueprint untouched' })
  await save()
  const saved = await report()
  assert.equal(saved.savedPurpose, 'processing'); assert.equal(saved.savedKind, 'processing')
  assert.deepEqual(saved.links, original.links); assert.deepEqual(saved.inks, original.inks)
  assert.ok(Number(saved.rate) < Number(original.rate))
  await page.locator('[data-purpose-blueprint]').click(); await page.waitForTimeout(500)
  const paused = page.locator('[data-id]').filter({ hasText: '交织双圆' })
  assert.ok((await paused.innerText()).includes('由染墨器或混合器调用'))
  assert.ok(await paused.locator('.react-flow__handle').count() > 0)
  await page.screenshot({ path: out + '/blueprint-paused.png' })
  await page.evaluate(() => window.sigilPurposeFixture.reloadSave()); await ready()
  assert.equal((await report()).savedPurpose, 'processing')
  checks.push({ case: 'normal save and save roundtrip preserve processing use and dormant amplifier links', ...saved })
  await page.locator('[data-sigil-purpose]').click(); await ready(); await save()
  const restored = await report()
  assert.equal(restored.savedKind, 'amplifier'); assert.equal(restored.rate, original.rate)
  assert.deepEqual(restored.links, original.links); assert.deepEqual(restored.inks, original.inks)
  checks.push({ case: 'switching back and saving restores the original amplifier output and ports', before: original, after: restored })
  await page.evaluate(() => window.sigilPurposeFixture.addGuides()); await ready()
  await page.locator('[data-sigil-purpose]').click(); await ready()
  assert.equal((await report()).draftKind, 'processing')
  await page.locator('[data-sigil-purpose]').click(); await ready()
  assert.equal((await report()).draftKind, 'amplifier')
  assert.ok(workers.some(u => u.includes('compute.worker')))
  checks.push({ case: 'background Worker does not reuse analysis from the other purpose' })
  await page.keyboard.press('Control+z'); await ready()
  await page.keyboard.press('Control+z'); await ready()
  await page.keyboard.press('Control+z'); await ready()
  await page.locator('[data-sigil-purpose]').click(); await ready()
  await page.getByRole('button', { name: '查看加工阵 WIKI', exact: true }).click()
  await page.getByText('完成「加工阵研习」后，同时符合增幅阵与加工阵结构判定', { exact: false }).waitFor()
  await page.screenshot({ path: out + '/wiki.png' })
  checks.push({ case: 'WIKI explains purpose switching and saved blueprint effects' })
  await page.evaluate(() => window.sigilPurposeFixture.load()); await ready()
  await page.setViewportSize({ width: 460, height: 920 }); await page.waitForTimeout(350)
  await page.locator('[data-sheet="studio"] .m-sheet-tab').first().click()
  assert.equal((await report()).draftKind, 'processing') // Navigation resumes the unsaved draft.
  await page.locator('[data-sigil-purpose]').click(); await ready()
  assert.equal((await report()).draftKind, 'amplifier')
  await page.locator('[data-sigil-purpose]').click(); await ready()
  assert.equal((await report()).draftKind, 'processing')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
  await page.screenshot({ path: out + '/mobile-processing.png' })
  checks.push({ case: 'navigation retains the draft; mobile type label switches both ways without horizontal overflow' })
  // Existing formal examples still need an explicit processing purpose after
  // removing automatic classification. They also use isolated memory storage.
  const origin = new URL(url).origin, demo = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  demo.on('pageerror', e => errors.push(e.message))
  await demo.goto(origin + '/tests/fixtures/ink-methods.html', { waitUntil: 'networkidle' })
  await demo.waitForFunction(() => window.inkMethodsFixture?.studio.getState().solveReady)
  const methods = await demo.evaluate(() => window.inkMethodsFixture.report())
  assert.equal(methods.kind, 'processing'); assert.ok(methods.E > 0 && methods.Y > 1 && methods.rate > 0)
  checks.push({ case: 'existing mature processing example still binds to a real ink device', ...methods })
  await demo.goto(origin + '/tests/fixtures/ink-production-blueprint.html', { waitUntil: 'networkidle' })
  await demo.waitForFunction(() => !!window.inkProductionFixture)
  const production = await demo.evaluate(() => window.inkProductionFixture.report())
  for (const color of ['fire', 'water', 'steam']) assert.ok(production[color].E > 0 && production[color].Y > 1)
  checks.push({ case: 'archived processing bindings and unused formal alternatives remain usable', ...production })
  await demo.close()
  await page.setViewportSize({ width: 1600, height: 1000 })
  const structuralCases = []
  for (const name of ['single', 'concentric', 'tangent', 'disjoint', 'open', 'core', 'dual']) {
    for (const purpose of ['amplifier', 'processing']) {
      await page.evaluate(([name, purpose]) => window.sigilPurposeFixture.previewCase(name, purpose), [name, purpose])
      await ready()
      const r = await report()
      assert.equal(r.switchable, name === 'dual')
      assert.equal(await page.locator('[data-sigil-purpose]').count(), name === 'dual' ? 1 : 0)
      assert.equal(r.draftKind, name === 'core' ? 'generator' : name === 'dual' ? purpose : 'amplifier')
      structuralCases.push({ name, preference: purpose, kind: r.draftKind, switchable: r.switchable })
    }
  }
  checks.push({ case: 'switch appears only for dual structural matches; seven shapes checked under both stored purposes', rows: structuralCases })
  assert.deepEqual(errors, [])
  writeFileSync(out + '/browser.json', JSON.stringify({ url, checks, errors, workers,
    scope: 'Headless Edge, actual App, native saves and background Worker, desktop and mobile viewport. Does not cover physical touch devices or full ink pacing.' }, null, 2) + '\n')
  console.log(JSON.stringify({ out, checks: checks.length, errors }))
} finally { await browser.close() }
