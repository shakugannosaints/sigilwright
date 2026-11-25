import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

// Run against a local production preview so the three separately loaded stages are observable.
const base = process.argv[2] ?? 'http://127.0.0.1:4173'
const output = process.argv[3]
if (output) await mkdir(output, { recursive: true })
async function shot(page, name) {
  if (!output) return
  await page.mouse.move(1, 1)
  await page.evaluate(async () => {
    document.activeElement?.blur()
    for (const close of document.querySelectorAll('.tip-actions button:last-child,.toast-x')) close.click()
    await document.fonts.ready
  })
  await page.screenshot({ path: path.join(output, name + '.png'), animations: 'disabled' })
}
const settingsKey = 'sigilwright.settings.v1'
const skins = ['default', 'brass', 'blueprint', 'obsidian']

async function sampleSave() {
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch:null },
    optimizeDeps: { noDiscovery:true, include:[] }, appType: 'custom' })
  try {
    await vite.ssrLoadModule('/src/content/index.ts')
    const { Game } = await vite.ssrLoadModule('/src/core/economy/game.ts')
    const { serialize } = await vite.ssrLoadModule('/src/core/save/save.ts')
    const { graduationSamples } = await vite.ssrLoadModule('/src/content/testing/graduationPresets.ts')
    const { R } = await vite.ssrLoadModule('/src/core/registry/index.ts')
    const g = new Game()
    g.state.ward = 6; g.state.life.reforges = 1; g.state.life.playTime = 30
    g.state.flags.started = 1; g.state.flags.altar = 1; g.state.upgrades['u.capacity'] = 24
    g.state.research = R.research.all().filter(r => !r.retired && !r.disabled).map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(rule => [rule.id, 'mastered']))
    g.invalidate()
    const { name, doc } = graduationSamples(0).find(s => s.slot === 4)
    doc.ins = { text: 'SIGILWRIGHT', layout: 'ring', start: 18, size: 1.15 }
    const id = g.createDesign(name, doc)
    g.notice(g.analyzeDoc(doc, id))
    g.addNode('sigil', 180, 180, id)
    g.state.studioDraft = { designId: id, name, doc, editor: { tool: 'select', planarView: { zoom: .85, px: 0, py: -6 } } }
    g.state.album = [{ id:'a1', did:id, name, doc, P:312, at:30, sig:[], named:[], slot:0, stage:3 }]
    return serialize(g.state)
  } finally { await vite.close() }
}

const save = await sampleSave()
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', args: ['--mute-audio', '--renderer-process-limit=2'] })
async function context(phone = false, skin) {
  const ctx = await browser.newContext({ viewport: phone ? { width:390, height:844 } : { width:1920, height:1080 },
    hasTouch:phone, isMobile:phone, reducedMotion:'reduce' })
  await silenceBrowserContext(ctx)
  await ctx.addInitScript(({ key, save, skin }) => {
    if (sessionStorage.getItem('skin-audit')) return
    sessionStorage.setItem('skin-audit','1')
    const state = JSON.parse(save)
    state.lastSeen = Date.now()
    localStorage.setItem('sigilwright.save.v1', JSON.stringify(state))
    localStorage.setItem(key, JSON.stringify({ skin, guide:false, music:0, sfx:0, geometrySound:false, reduceMotion:true, performanceWarnings:false }))
  }, { key:settingsKey, save, skin })
  return ctx
}

const color = (page, selector, property) => page.locator(selector).first().evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property)
const rootSkin = page => page.locator('html').getAttribute('data-skin')
async function settings(page, skin) {
  await page.locator('.ts-settings:visible, .tb-right > button:last-child:visible').click()
  const option = page.locator(`.skin-options [data-choice="${skin}"]`)
  await option.click()
  assert.equal(await option.getAttribute('aria-pressed'), 'true')
  assert.equal(await rootSkin(page), skin === 'default' ? null : skin)
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).skin, settingsKey), skin)
  await page.keyboard.press('Escape')
}

async function coldStart(skin) {
  const ctx = await context(false, skin), page = await ctx.newPage()
  try {
    let releaseEntry, releaseMount
    const entry = new Promise(r => { releaseEntry = r }), mount = new Promise(r => { releaseMount = r })
    await page.route(/\/assets\/index-[^/]+\.js$/, async route => { await entry; await route.continue() })
    await page.route(/\/assets\/mount-[^/]+\.js$/, async route => { await mount; await route.abort('failed') })
    await page.goto(base, { waitUntil:'commit' })
    await page.locator('.startup-initial').waitFor()
    const valid = skins.includes(skin) && skin !== 'default'
    assert.equal(await rootSkin(page), valid ? skin : null)
    const background = await color(page, '#entry-desk .desk-ground', 'background-color')
    const paper = await page.locator('meta[name="theme-color"]').getAttribute('content')
    assert.equal(paper, valid ? (await color(page,'html','--skin-paper')).trim() : '#0b0e1a')
    releaseEntry()
    await page.locator('.startup-screen .startup-meter').waitFor()
    assert.equal(await color(page,'#entry-desk .desk-ground','background-color'), background)
    if (valid) await shot(page, 'loading-' + skin)
    releaseMount()
    await page.locator('.startup-recovery').waitFor()
    assert.equal(await rootSkin(page), valid ? skin : null)
    assert.equal(await color(page,'#startup-status','background-color'), background)
    await page.locator('.startup-advanced summary').click()
    await page.locator('.startup-advanced .startup-button.danger').waitFor()
  } finally { await ctx.close() }
}

async function gameScreens(phone) {
  const ctx = await context(phone), page = await ctx.newPage()
  const errors = []
  page.on('pageerror', e => { errors.push(e.stack); console.error(e.stack) })
  await page.addLocatorHandler(page.locator('.modal:has(.off-time)'), async dialog => {
    await dialog.locator('.modal-acts .primary').click()
  })
  try {
    await page.goto(base)
    await page.locator('.ts-settings').waitFor()
    assert.equal(await rootSkin(page), null)
    for (const skin of skins.slice(1)) {
      await settings(page, skin)
      await page.reload(); await page.locator('.ts-settings').waitFor()
      assert.equal(await rootSkin(page), skin)
      if (!phone) await shot(page, 'title-' + skin)
    }
    await settings(page, 'brass')
    // Save preparation can complete before the next automation command.
    await page.evaluate(() => {
      const watch = new MutationObserver(() => {
        const dialog = document.querySelector('.entry-actions')?.closest('.modal')
        if (!dialog) return
        window.entrySkin = { skin:document.documentElement.dataset.skin, paper:getComputedStyle(dialog).backgroundColor }
        watch.disconnect()
      })
      watch.observe(document.getElementById('ui'), { subtree:true, childList:true })
    })
    await page.locator('.ts-go').click()
    const nav = id => page.locator(`[data-guide="nav-${id}"]:visible`)
    await nav('studio').click()
    assert.deepEqual(await page.evaluate(() => window.entrySkin), { skin:'brass', paper:'rgb(251, 249, 240)' })
    const name = await page.locator('.st-name').inputValue()
    const world = page.locator('[data-studio-layer="geometry"] > g').first()
    const camera = await world.getAttribute('transform')
    for (const skin of ['brass', 'blueprint', 'obsidian', 'default']) {
      await settings(page, skin)
      const plate = world.locator('[data-instrument]')
      if (skin === 'default') assert.equal(await plate.count(), 0)
      else assert.equal(await plate.getAttribute('data-instrument'), skin)
      assert.equal(await page.locator('.st-name').inputValue(), name)
      assert.equal(await world.getAttribute('transform'), camera)
      await page.locator('[data-nested-renderer="studio-worker"][data-state="ready"]').waitFor({ state:'attached', timeout:30000 })
      // A themed DOM alone cannot change the pixels already painted in a Worker.
      await page.waitForFunction(() => {
        const source = document.querySelector('[data-nested-renderer="studio-worker"][data-state="ready"] canvas')
        if (!source) return false
        const palette = getComputedStyle(document.documentElement)
        const ink = ['--skin-face-ink','--skin-draw','--gold'].map(key => palette.getPropertyValue(key).trim()).find(Boolean)
        const expected = ink.slice(1).match(/../g).map(v => parseInt(v, 16))
        const sample = document.createElement('canvas')
        sample.width = source.width; sample.height = source.height
        const ctx = sample.getContext('2d', { willReadFrequently:true })
        ctx.drawImage(source, 0, 0)
        const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data
        for (let i=0, found=0; i<pixels.length; i+=16) {
          if (pixels[i+3] > 80 && expected.every((v,k) => Math.abs(v-pixels[i+k]) < 9) && ++found >= 12) return true
        }
        return false
      }, undefined, { polling:250, timeout:15000 })
      await shot(page, (phone ? 'phone-' : 'studio-') + skin)
    }
    await settings(page, 'blueprint')
    const pages = { blueprint:'.bp-canvas', ley:'.ley-view', album:'.al-view', codex:'.view.codex', library:'.library-view', stars:'.view.stars' }
    for (const [id, selector] of Object.entries(pages)) {
      await nav(id).click(); await page.locator(selector).waitFor()
      assert.equal(await rootSkin(page), 'blueprint')
      if (id === 'album') {
        const art = page.locator('.al-art[data-art-status="ready"] img').first()
        const before = await art.getAttribute('src')
        await settings(page, 'brass')
        assert.notEqual(await art.getAttribute('src'), before)
        await settings(page, 'blueprint')
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true)
    }
    assert.deepEqual(errors, [])
    console.log(phone ? 'Phone views passed' : 'Desktop views passed')
  } catch (error) {
    console.error('Visible dialog:', await page.locator('.modal-title:visible').allTextContents(), 'page errors:', errors)
    await shot(page, 'failed-' + (phone ? 'phone' : 'desktop'))
    throw error
  } finally { await ctx.close() }
}
try {
  for (const skin of [...skins,'unknown']) await coldStart(skin)
  await gameScreens(false); await gameScreens(true)
  console.log('Verified first paint, startup, recovery, settings, reload, studio painter, album and all navigation on desktop and phone.')
} finally { await browser.close() }
