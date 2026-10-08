import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const base = process.env.SW_TEST_URL ?? 'http://127.0.0.1:5178'
const out = process.env.SW_TEST_OUTPUT ?? 'F:/temp/codex/sigilwright-infinity-20261009'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: ['--ignore-gpu-blocklist'] }).catch(() => chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist'] }))
const errors = [], report = { steps: [] }
let page
try {
  page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.on('pageerror', e => errors.push(String(e)))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`${base}/tests/fixtures/infinity.html`)
  await page.waitForFunction(() => window.infinityTest?.game)
  const shot = async name => { await page.screenshot({ path: path.join(out, `${name}.png`) }); report.steps.push(name) }
  const read = () => page.evaluate(() => {
    const { game: g } = window.infinityTest
    return { rank: g.state.flags['infinity.rank'] ?? 0, research: g.state.research.filter(r => r.includes('boundary') || r.includes('infinity')),
      flags: Object.fromEntries(Object.entries(g.state.flags).filter(([k]) => k.startsWith('infinity.'))),
      mana: g.state.res.mana.toString(), rate: g.produce.mana?.toString(), container: g.state.flags['infinity.container'] }
  })
  const waitReady = () => page.waitForFunction(() => {
    const { game, studio } = window.infinityTest, s = studio.getState()
    return s.solveReady && game.draftAnalysis(s.doc, s.designId)
  }, undefined, { timeout: 30000 })
  const command = async text => {
    const box = page.locator('.cmd-input')
    await box.fill(text); await box.press('Enter')
    await page.waitForFunction(() => !document.querySelector('.cmd-input')?.value)
    await box.press('Escape')
    if (text !== 'save') await waitReady()
  }
  const open = async id => {
    await page.evaluate(id => window.infinityTest.ui.getState().openStudio(id), id)
    await page.waitForSelector('.studio-canvas'); await waitReady()
  }
  const select = async id => {
    await page.evaluate(id => window.infinityTest.studio.getState().select([id]), id)
    await page.waitForSelector('.studio-props')
  }
  const illustrated = async () => {
    await page.waitForFunction(() => document.querySelector('[data-family-preview] use'))
    const paths = await page.locator('[data-family-preview] path').evaluateAll(nodes => nodes.map(n => n.getAttribute('d')).join('|'))
    if (!paths.includes('L')) throw new Error('Family preview has no constructed polygons')
    return paths
  }
  const study = async id => {
    await page.evaluate(id => window.infinityTest.ui.getState().focusCodex(id), id)
    const card = page.locator(`[data-guide="res-${id}"]`)
    await card.waitFor(); await card.click(); await card.click()
    await page.waitForFunction(id => window.infinityTest.game.hasResearch(id), id)
  }

  if (await page.locator('[data-branch="boundary"]').count()) throw new Error('Boundary visible before graduation')
  await page.getByRole('button', { name: '正常毕业', exact: true }).click()
  await page.waitForSelector('.ending')
  const ending = await page.locator('.ending').innerText()
  if (!ending.includes('新的研究') || ending.includes('无穷')) throw new Error('Graduation copy')
  await shot('01-graduation')
  await page.locator('.modal-acts .primary').click()
  await page.getByRole('button', { name: '跳过资源积累', exact: true }).click()
  for (const suffix of ['scale', 'precision', 'feedback', 'recursion', 'anchor']) await study(`r.boundary.${suffix}`)
  if ((await read()).rank) throw new Error('Research alone triggered entry')
  await shot('02-prerequisites')
  await page.getByRole('button', { name: '打开递归试验', exact: true }).click()
  await waitReady()
  const id = await page.evaluate(() => window.infinityTest.studio.getState().designId)
  await command(`sub did=${id.slice(1)} r=.35 x=-.25 y=.1`)
  await command('save')
  report.afterSave = await read()
  if (!report.afterSave.rank) report.editorAfterSave = await page.evaluate(() => {
    const { game: g, studio } = window.infinityTest, s = studio.getState()
    return { saved: g.state.designs[s.designId], solved: s.solveReady, draft: !!g.draftAnalysis(s.doc, s.designId),
      studies: ['scale', 'precision', 'feedback', 'recursion', 'anchor'].map(x => [x, g.hasResearch(`r.boundary.${x}`)]) }
  })
  await page.waitForSelector('.infinity-modal')
  if ((await read()).rank !== 1) throw new Error('No countable entry')
  await shot('03-countable-entry')
  await page.getByRole('button', { name: '打开阵图', exact: true }).click()
  await waitReady()
  report.n0 = await read()
  if (!(Number(report.n0.rate) > 0)) throw new Error('Starter container does not produce')
  const container = `d${report.n0.container}`
  report.n0.projection = await illustrated()
  await shot('04-starter-sequence')
  await select('s3')
  await page.getByRole('button', { name: '编辑子阵', exact: true }).click()
  await waitReady()
  const template = await page.evaluate(() => window.infinityTest.studio.getState().designId)
  await shot('05-geometric-input')
  await page.getByRole('button', { name: '跳过资源积累', exact: true }).click()
  await study('r.infinity.transfer')
  await open(template)
  await command('circle x=-.35 y=0 r=.2 guide=1')
  await select('s1')
  await page.locator('.family-fields label').filter({ hasText: '接续映射圆' }).locator('select').selectOption('4')
  await page.getByRole('button', { name: '构造并声明接续输出', exact: true }).click()
  await waitReady(); await command('save')
  await page.waitForFunction(() => window.infinityTest.game.state.flags['infinity.feedback'] === 1)
  await study('r.infinity.limit')
  await open(container)
  await command(`del #3\nlimit did=${template.slice(1)} r=.85 seed=1`)
  await page.waitForFunction(() => document.querySelector('[data-family-report]')?.textContent.includes('退化'))
  await shot('06-collapsed-limit')
  await command('save')
  await select('s4')
  await page.getByRole('button', { name: '编辑子阵', exact: true }).click()
  await waitReady(); await select('s1')
  await page.locator('.family-fields label').filter({ hasText: '尺寸来源' }).locator('select').selectOption('0')
  await waitReady(); await command('save')
  await page.waitForFunction(() => window.infinityTest.game.state.flags['infinity.limit'] === 1)
  await study('r.infinity.solutions')
  await shot('07-infinity-research')
  await open(template)
  await command('circle x=.35 y=0 r=.2 guide=1')
  await select('s1')
  await page.locator('.family-fields label').filter({ hasText: '接续映射圆' }).locator('select').selectOption('6')
  await page.getByRole('button', { name: '构造并声明接续输出', exact: true }).click()
  await waitReady(); await command('save')
  await open(container); await select('s4')
  await page.getByRole('checkbox', { name: '保留全部接续解', exact: true }).check()
  await waitReady()
  await page.waitForFunction(() => document.querySelector('[data-family-report]')?.textContent.includes('ℵ₁'))
  report.completeProjection = await illustrated()
  await shot('08-complete-family')
  await command('save'); await page.waitForSelector('.infinity-modal')
  report.n1 = await read()
  if (report.n1.rank !== 2) throw new Error('No uncountable entry')
  await shot('09-uncountable-entry')
  await page.getByRole('button', { name: '打开阵图', exact: true }).click(); await waitReady()
  const preview = page.locator('.family-report select')
  const firstProjection = await illustrated()
  await preview.selectOption('32')
  await page.waitForFunction(first => [...document.querySelectorAll('[data-family-preview] path')].map(n => n.getAttribute('d')).join('|') !== first, firstProjection)
  report.otherProjection = await illustrated()
  await page.waitForTimeout(300); await shot('10-other-solution')
  await page.getByRole('button', { name: '重读内存存档', exact: true }).click()
  if ((await read()).rank !== 2) throw new Error('Reload lost cardinality')
  await open(container)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(500); await shot('11-mobile')
  report.errors = errors
  if (errors.length) throw new Error(errors.join('\n'))
  report.passed = true
  console.log(JSON.stringify(report, null, 2))
} catch (error) {
  report.error = String(error); report.errors = errors
  if (page) {
    report.debug = await page.evaluate(async () => {
      const { game: g, studio, ui } = window.infinityTest, s = studio.getState()
      const { proveCountable } = await import('/src/core/sigil/boundary.ts')
      return { flags: g.state.flags, research: g.state.research.filter(id => id.includes('boundary') || id.includes('infinity')),
        editor: { id: s.designId, doc: s.doc, solved: s.solveReady }, saved: g.state.designs[s.designId],
        proof: proveCountable(s.designId, g.state.designs, g.ctx()), modal: ui.getState().modal,
        text: document.querySelector('.cmd-msg')?.textContent }
    }).catch(() => undefined)
    await page.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {})
  }
  console.error(JSON.stringify(report, null, 2)); process.exitCode = 1
} finally {
  writeFileSync(path.join(out, 'verification.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
