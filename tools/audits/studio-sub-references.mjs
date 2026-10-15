import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// node tools/audits/studio-sub-references.mjs <Vite URL> <output directory>
const base = process.argv[2] || 'http://127.0.0.1:5190'
const output = process.argv[3] || 'F:/temp/codex/sigilwright-sub-references-20261016'
mkdirSync(output, { recursive: true })
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync(edge) ? edge : undefined) })
const results = [], errors = []

async function exercise(viewport, mobile = false) {
  const name = mobile ? 'mobile' : 'desktop'
  const context = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, locale: 'zh-CN' })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', error => errors.push({ name, error: error.message }))
  const capture = async label => {
    // Dismiss routine save receipts before inspecting the editor. Leave open
    // pickers untouched: a real outside click would dismiss those as well.
    if (!await page.locator('.sub-pick').count()) for (const close of await page.locator('.toast-x').all()) {
      if (await close.isVisible()) await close.click()
    }
    await page.screenshot({ path: join(output, `${name}-${label}.png`) })
    writeFileSync(join(output, `${name}-${label}.yml`), await page.locator('body').ariaSnapshot())
  }
  const settle = () => page.waitForFunction(() => window.referenceAudit.useStudio.getState().solveReady, {}, { timeout: 30000 })
  const save = async () => { await settle(); await page.locator('[data-guide="save"]').click(); await settle() }
  const canvasPoint = (x, y = 0) => page.locator('[data-studio-layer="geometry"] > g').first().evaluate((element, point) => {
    const p = new DOMPoint(point.x, point.y).matrixTransform(element.getScreenCTM())
    return { x: p.x, y: p.y }
  }, { x, y })
  const drag = async radius => {
    const a = await canvasPoint(0), b = await canvasPoint(radius)
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 12 }); await page.mouse.up()
  }
  const selectReference = async () => {
    await page.locator('[data-tool="select"]').click()
    // Snapping can choose a nearby construction radius, especially on phones.
    const p = await page.evaluate(() => window.referenceAudit.useStudio.getState().doc.shapes.find(s => s.prim === 'sub').p)
    const point = await canvasPoint(p.cx + p.r, p.cy); await page.mouse.click(point.x, point.y)
    try { await page.getByRole('combobox', { name: '引用阵图', exact: true }).waitFor() }
    catch (error) {
      console.log(JSON.stringify({ name, point, p, hit: await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 180), point), selection: await page.evaluate(() => window.referenceAudit.useStudio.getState().selection) }))
      throw error
    }
  }
  const assertInViewport = async locator => {
    const box = await locator.boundingBox(), size = page.viewportSize()
    assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= size.width + 1 && box.y + box.height <= size.height + 1, JSON.stringify(box))
  }
  try {
    await page.addInitScript(() => localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ locale: 'zh-CN', music: 0, sfx: 0, guide: false, reduceMotion: true, geometrySound: false, performanceWarnings: false })))
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('button')
    await page.evaluate(async () => {
      const [{ Game }, { replaceGame, stopLoop, initializeSaves }, { useUI }, { useStudio }, { addShape }, { emptyDoc }] = await Promise.all([
        import('/src/core/economy/game.ts'), import('/src/ui/runtime.ts'), import('/src/ui/store.ts'), import('/src/ui/studio/studioStore.ts'), import('/src/core/sigil/ops.ts'), import('/src/core/sigil/types.ts'),
      ])
      await initializeSaves(); stopLoop()
      const g = new Game()
      g.state.ward = 4; g.state.research = ['r.pent', 'r.sub', 'r.arc', 'r.sub.cycle', 'r.sub.depth2']
      g.state.flags.started = 1; g.state.rules['core.sub'] = 'mastered'; g.state.rules['core.pent'] = 'mastered'; g.invalidate(); replaceGame(g)
      useUI.setState(s => ({ view: 'studio', modal: null, studioDesign: undefined, studioResume: false, studioNonce: s.studioNonce + 1, settings: { ...s.settings, music: 0, sfx: 0, guide: false, reduceMotion: true, geometrySound: false, performanceWarnings: false } }))
      useStudio.getState().load(undefined)
      window.referenceAudit = { g, useUI, useStudio, addShape, emptyDoc }
    })
    await page.locator('[data-studio-layer="geometry"]').waitFor()
    await page.locator('.st-name').fill('A'); await drag(.6); await settle()
    await page.locator('[data-tool="sub"]').click()
    assert.match(await page.locator('.sub-pick-unavailable').innerText(), /先将当前生成阵保存/)
    await assertInViewport(page.locator('.sub-pick')); await capture('unsaved')
    await page.locator('.st-name').click(); await save()
    const original = await page.evaluate(() => window.referenceAudit.useStudio.getState().designId)
    await page.locator('[data-tool="sub"]').click()
    const selfRow = page.locator('.sub-pick-row').first()
    assert.match(await selfRow.innerText(), /当前阵图 · 自引用/)
    await assertInViewport(page.locator('.sub-pick')); await capture('self-picker')
    await selfRow.click()
    assert.match(await page.locator('.sub-tool-target').innerText(), /A/)
    await assertInViewport(page.locator('.sub-tool-target')); await capture('placement-target')
    await page.locator('.sub-tool-target').click()
    assert.equal(await selfRow.getAttribute('aria-pressed'), 'true')
    await selfRow.click()
    await drag(.4); await save()
    await page.getByRole('button', { name: '复制阵图', exact: true }).click(); await settle()
    const copy = await page.evaluate(() => window.referenceAudit.useStudio.getState().designId)
    assert.notEqual(copy, original)
    await page.locator('.st-name').fill('B'); await save(); await selectReference()
    if (!mobile) assert.match(await page.getByTestId('subarray-breakdown').innerText(), /含自引用/)
    const target = page.getByRole('combobox', { name: '引用阵图', exact: true })
    assert.equal(await target.inputValue(), original.slice(1))
    const relation = await page.getByLabel('子阵引用关系', { exact: true }).innerText()
    assert.match(relation, /B/); assert.match(relation, /A/)
    await capture('copy-keeps-A')
    await target.selectOption(copy.slice(1)); await save()
    assert.match(await page.getByLabel('子阵引用关系', { exact: true }).innerText(), /当前阵图 · 自引用/)
    await capture('self-properties')
    await page.locator('.studio-top .design-menu').first().getByRole('button').first().click()
    await page.locator('.dm-item .dm-row').filter({ hasText: /^A$/ }).click(); await settle(); await selectReference()
    await target.selectOption(copy.slice(1)); await save()
    const path = await page.evaluate(() => {
      const { g, useStudio } = window.referenceAudit, s = useStudio.getState()
      return g.inspectEconomicDoc(s.doc, s.designId).inspection.nodes.map(node => g.state.designs[node.design]?.name)
    })
    assert.equal(path[0], 'A'); assert.ok(path.length > 2 && path.slice(1).every(n => n === 'B'), JSON.stringify(path))
    results.push({ name, journey: 'saved self-reference, copy, retarget and A → B → B…', path })

    // Bulk replacement has independent sources with the same name. Setup only;
    // subsequent changes and undo all go through player controls.
    const ids = await page.evaluate(() => {
      const { g, useStudio, useUI, addShape, emptyDoc } = window.referenceAudit
      const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
      const b = g.createDesign('同名阵图', tri()), c = g.createDesign('同名阵图', tri())
      let doc = tri()
      for (const [id, cx, r] of [[b, 0, .25], [b, -.5, .18], [c, .5, .18]]) doc = addShape(doc, 'sub', { cx, cy: 0, r, rot: 0, did: Number(id.slice(1)) }).doc
      const mother = g.createDesign('批量引用', doc)
      useStudio.getState().load(mother); useUI.getState().openStudio(mother)
      return { b, c, mother }
    })
    await settle(); await selectReference()
    const refs = () => page.evaluate(() => window.referenceAudit.useStudio.getState().doc.shapes.filter(s => s.prim === 'sub').map(s => s.p.did))
    const before = await refs(), b = Number(ids.b.slice(1)), c = Number(ids.c.slice(1))
    assert.deepEqual(before, [b, b, c])
    const all = page.getByRole('checkbox', { name: /同时更改这 2 个/ })
    assert.equal(await all.isChecked(), false)
    const options = await target.locator('option').allTextContents()
    assert.ok(options.includes(`同名阵图 · 阵图 #${b}`) && options.includes(`同名阵图 · 阵图 #${c}`), options.join('\n'))
    await target.selectOption(String(c)); assert.deepEqual(await refs(), [c, b, c])
    await page.locator('[data-guide="undo"]').click(); assert.deepEqual(await refs(), before)
    await all.check(); await capture('bulk-choice'); await target.selectOption(String(c)); assert.deepEqual(await refs(), [c, c, c])
    await page.locator('[data-guide="undo"]').click(); assert.deepEqual(await refs(), before)
    results.push({ name, bulk: 'single replacement, explicit bulk replacement and atomic undo', duplicateNames: options.filter(s => s.startsWith('同名阵图')) })

    await page.evaluate(async () => {
      const { setLocale } = await import('/src/i18n/index.ts')
      setLocale('en-US')
    })
    await page.getByRole('combobox', { name: 'Referenced design', exact: true }).waitFor(); await capture('english')
    await page.evaluate(async () => {
      const { setLocale } = await import('/src/i18n/index.ts'); setLocale('zh-CN')
      const { g, useStudio } = window.referenceAudit
      g.state.research = g.state.research.filter(id => id !== 'r.sub.cycle'); g.invalidate()
      useStudio.getState().set({ selection: [] })
    })
    await page.locator('[data-tool="sub"]').click()
    assert.match(await page.locator('.sub-pick-unavailable').innerText(), /研究「有限回环」/)
    await assertInViewport(page.locator('.sub-pick')); await capture('locked-self')
    if (mobile) {
      await page.locator('.st-name').click()
      await page.setViewportSize({ width: 320, height: 568 })
      await page.locator('.st-name').fill('用于辨认引用目标的较长阵图名称')
      await page.locator('[data-tool="sub"]').click()
      await assertInViewport(page.locator('.sub-pick'))
      await page.locator('.sub-pick-row').last().scrollIntoViewIfNeeded(); await capture('short-window')
      await page.locator('.sub-pick-row').last().click()
      await assertInViewport(page.locator('.sub-tool-target'))
      results.push({ name, shortWindow: '320×568, long name and scrollable reference list' })
      await page.setViewportSize(viewport)
    } else {
      await page.locator('.st-name').click(); await page.setViewportSize({ width: 900, height: 600 })
      await page.evaluate(() => window.referenceAudit.useUI.getState().setSettings({ uiScale: 1.25, fontScale: 1.15 }))
      await page.locator('[data-tool="sub"]').click(); await assertInViewport(page.locator('.sub-pick'))
      await page.locator('.sub-pick-row').last().scrollIntoViewIfNeeded(); await page.locator('.sub-pick-row').last().click()
      const labelBox = await page.locator('.sub-tool-target').boundingBox(), railBox = await page.locator('.studio-tools').boundingBox()
      assert.ok(labelBox.x >= railBox.x + railBox.width, JSON.stringify({ labelBox, railBox }))
      await capture('scaled-toolbar'); results.push({ name, scale: '125% UI, 115% font and two-column toolbar' })
      await page.evaluate(() => window.referenceAudit.useUI.getState().setSettings({ uiScale: 1, fontScale: 1 }))
      await page.setViewportSize(viewport)
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false)
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.studio-canvas'), svg = document.querySelector('[data-studio-layer="geometry"]')
      return svg.width.baseVal.value === canvas.clientWidth && svg.height.baseVal.value === canvas.clientHeight
    })
    await selectReference()
    const draftBeforeWiki = await page.evaluate(() => JSON.stringify(window.referenceAudit.useStudio.getState().doc))
    await page.getByRole('button', { name: '引用阵图 · ?', exact: true }).click()
    const tutorial = page.getByRole('heading', { name: /选择与更换引用阵图$/ })
    await tutorial.waitFor(); await tutorial.scrollIntoViewIfNeeded(); await capture('wiki-tutorial')
    assert.equal(await page.evaluate(() => JSON.stringify(window.referenceAudit.useStudio.getState().doc)), draftBeforeWiki)
    results.push({ name, help: 'reference-field question mark opens the specific wiki tutorial and preserves the draft' })
  } catch (error) {
    await capture('failure').catch(() => {})
    writeFileSync(join(output, `${name}-failure.json`), JSON.stringify(await page.evaluate(() => {
      const s = window.referenceAudit.useStudio.getState()
      return { name: s.name, selection: s.selection, shapes: s.doc.shapes }
    }).catch(() => null), null, 2))
    throw error
  } finally { await context.close() }
}

try {
  await exercise({ width: 1440, height: 1000 })
  await exercise({ width: 390, height: 844 }, true)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ results, errors, output }, null, 2))
} finally {
  writeFileSync(join(output, 'report.json'), JSON.stringify({ results, errors }, null, 2))
  await browser.close()
}
