import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5196'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-recommendation-20261025')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const engine = process.env.RECOMMEND_ENGINE ?? 'chromium'
const boundaries = process.env.RECOMMEND_BOUNDARIES === '1'
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const graduated = gunzipSync(await readFile(new URL('../../docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-graduated.txt.gz', import.meta.url))).toString()
const checks = [], errors = [], measurements = []
const check = (label, ok) => { assert.ok(ok, label); checks.push(label) }
const sizes = boundaries ? [[390, 844, true, 'zh-CN', 1]] : engine === 'webkit' ? [[390, 844, true, 'zh-CN', 1], [320, 568, true, 'en-US', 1.5]] : [
  [1440, 1000, false, 'zh-CN', 1], [390, 844, true, 'zh-CN', 1], [320, 568, true, 'en-US', 1.5],
  [430, 932, true, 'zh-CN', 1.5], [844, 390, true, 'en-US', 1], [820, 1180, true, 'en-US', 1.5], [1180, 820, true, 'zh-CN', 1],
].filter(([width]) => !process.env.RECOMMEND_WIDTH || width === Number(process.env.RECOMMEND_WIDTH))
try {
  for (const [width, height, touch, locale, fontScale] of sizes) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' })
    await silenceBrowserContext(context)
    await context.addInitScript(() => {
      const Native = window.Worker
      window.recommendWorkers = { active: 0, started: 0, fail: false }
      window.Worker = class extends Native {
        constructor(url, options) {
          const tracked = options?.name === 'recommendation'
          if (tracked && window.recommendWorkers.fail) throw new Error('fixture Worker denied')
          super(url, options)
          if (tracked) {
            window.recommendWorkers.active++; window.recommendWorkers.started++
            window.recommendWorkers.result = undefined
            this.addEventListener('message', ({ data }) => { if (data.result) window.recommendWorkers.result = data.result })
            let closed = false
            const terminate = this.terminate.bind(this)
            this.terminate = () => { if (!closed) { closed = true; window.recommendWorkers.active-- }; terminate() }
          }
        }
      }
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base, { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: '开始', exact: true }).click()
    await page.locator('.studio-stage').waitFor()
    await page.evaluate(async () => { const r = await import('/src/ui/runtime.ts'); await r.initializeSaves() })
    await page.waitForFunction(async () => !(await import('/src/ui/runtime.ts')).saveIsBusy())
    await page.evaluate(async ({ locale, fontScale }) => {
      const runtime = await import('/src/ui/runtime.ts'), { Game } = await import('/src/core/economy/game.ts')
      const { useUI } = await import('/src/ui/store.ts'), { R } = await import('/src/core/registry/index.ts')
      runtime.stopLoop()
      const g = new Game()
      if (!runtime.replaceGame(g)) throw new Error('Could not install recommendation fixture')
      runtime.stopLoop()
      useUI.getState().setSettings({ locale, fontScale, guide: false, reduceMotion: true, performanceWarnings: false, music: 0, sfx: 0, geometrySound: false })
      useUI.setState({ modal: null, toasts: [] }); useUI.getState().setView('library')
      window.recommendQA = { runtime, useUI, Game, R }
      window.recommendState = () => {
        const s = runtime.game.state
        return JSON.stringify([s.res, s.research, s.rules, s.stars, s.designs, s.nextId, s.blueprint, s.flags, s.life])
      }
    }, { locale, fontScale })
    await page.locator('[data-recommend-entry]').click()
    await page.locator('[data-recommendation]').waitFor()
    check(`${width}: library tools fit the sidebar`, await page.locator('.wiki-sidebar').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    check(`${width}: new-player targets`, await page.locator('.recommend-elements input').count() === 1)
    const run = async label => {
      const before = await page.evaluate(() => window.recommendState())
      const start = Date.now()
      await page.locator('[data-recommend-start]').click()
      await page.locator('[data-recommend-result="0"]').waitFor({ timeout: 40_000 })
      await page.waitForFunction(() => window.recommendWorkers.active === 0)
      check(`${width} ${label}: read-only search`, before === await page.evaluate(() => window.recommendState()))
      const text = await page.locator('[data-recommend-result="0"]').innerText()
      check(`${width} ${label}: resolved values`, !/recommend\.|NaN|undefined/.test(text))
      const best = await page.evaluate(() => {
        const r = window.recommendWorkers.result, c = r?.candidates[0]
        return c && { tested: r.tested, engineMs: r.elapsedMs, load: c.load, capacity: c.capacity, utilization: c.load / c.capacity,
          efficiency: c.efficiency, shapes: c.doc.shapes.length, rates: c.rates, m: c.m, throughput: c.throughput }
      })
      check(`${width} ${label}: native capacity is substantially used`, !!best && best.utilization >= (label === 'new-fire' ? .9 : .98))
      measurements.push({ width, height, locale, fontScale, label, elapsedMs: Date.now() - start, metrics: text, best })
    }
    await run('new-fire')
    const oldCount = await page.evaluate(() => window.recommendQA.runtime.game.state.designOrder.length)
    await page.locator('[data-recommend-copy="0"]').click()
    check(`${width}: copies one independent design`, await page.evaluate(n => window.recommendQA.runtime.game.state.designOrder.length === n + 1, oldCount))
    check(`${width}: repeated copy replaced by explicit actions`, await page.locator('[data-recommend-copy="0"]').count() === 0)
    if (boundaries) {
      await page.locator('.recommend-card-actions .btn').nth(1).click()
      await page.locator('.sigil-share').waitFor()
      await page.locator('.share-formats button').nth(2).click()
      await page.waitForFunction(() => document.querySelector('.share-code-body textarea')?.value.startsWith('SWDP1.'))
      check('copied recommendation produces an ordinary SWDP1 share code', true)
      await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('fixture clipboard denied')) } }))
      await page.locator('.sigil-share .modal-acts .btn.primary').click()
      check('clipboard refusal leaves the full share code selected', await page.locator('.share-code-body textarea').evaluate(el => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length))
      await page.evaluate(() => window.recommendQA.useUI.getState().setModal(null))
    }
    await page.locator('.recommend-card-actions .btn').first().click()
    await page.locator('.studio-stage').waitFor()
    check(`${width}: opens saved drawing for editing`, await page.evaluate(async () => {
      const { useStudio } = await import('/src/ui/studio/studioStore.ts'), state = useStudio.getState()
      return !!state.designId && state.doc.shapes.length > 0
    }))
    await page.waitForFunction(() => !window.recommendQA.runtime.saveIsBusy())
    await page.evaluate(async raw => {
      const q = window.recommendQA, { deserialize } = await import('/src/core/save/save.ts')
      const g = new q.Game(deserialize(raw))
      if (!q.runtime.replaceGame(g)) throw new Error('Could not install graduated fixture')
      q.runtime.stopLoop(); q.useUI.setState({ modal: null, toasts: [] }); q.useUI.getState().setView('library')
    }, graduated)
    await page.locator('[data-recommend-entry]').click()
    const available = await page.locator('.recommend-elements input').count()
    check(`${width}: progressed element targets`, available >= 5)
    // A graduated ordinary save has all base channels. Select fire + water.
    await page.locator('.recommend-elements input[value=water]').check()
    await run('graduated-fire-water')
    const reader = await page.locator('.wiki-reader').evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth }))
    check(`${width}: no horizontal reading overflow`, reader.scroll <= reader.client + 1)
    const button = await page.locator('[data-recommend-copy="0"]').boundingBox()
    check(`${width}: copy touch area`, !!button && button.width >= 44 && button.height >= 44)
    await page.locator('[data-recommend-result="0"]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(out, `${engine}-${width}-${locale}-${fontScale}-generator.png`) })
    await page.locator('[data-recommend-copy="0"]').click()
    await page.locator('.recommend-card-actions .btn').first().click()
    await page.locator('.studio-stage').waitFor()
    check(`${width}: capacity-sized drawing opens intact in the studio`, await page.evaluate(async () => {
      const { useStudio } = await import('/src/ui/studio/studioStore.ts')
      const state = useStudio.getState(), result = window.recommendWorkers.result
      return state.doc.shapes.length === result.candidates[0].doc.shapes.length && state.doc.shapes.length > 80
    }))
    await page.evaluate(() => window.recommendQA.useUI.getState().setView('library'))
    await page.locator('[data-recommend-entry]').click()
    await page.locator('.recommend-modes button').nth(1).click()
    await run('graduated-amplifier')
    await page.locator('[data-recommend-result="0"]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: path.join(out, `${engine}-${width}-${locale}-${fontScale}-amplifier.png`) })
    await page.evaluate(() => {
      const g = window.recommendQA.runtime.game
      g.state.rules['gl.sym'] = 'aware'; g.invalidate()
    })
    await page.waitForFunction(() => document.querySelector('[data-recommend-copy="0"]')?.disabled)
    check(`${width}: stale result blocks copying`, await page.locator('[data-recommend-copy="0"]').isDisabled())
    await page.locator('[data-recommend-start]').click()
    await page.locator('.recommend-actions button').nth(1).click()
    check(`${width}: cancellation terminates worker`, await page.evaluate(() => window.recommendWorkers.active === 0))
    await page.locator('[data-recommend-start]').click()
    // Opening the existing canonical Wiki help leaves the current tool mounted;
    // navigating to another article must dispose it completely.
    await page.evaluate(() => window.recommendQA.useUI.getState().setView('codex'))
    await page.waitForFunction(() => window.recommendWorkers.active === 0)
    check(`${width}: navigation terminates search`, await page.evaluate(() => window.recommendWorkers.active === 0))
    await page.evaluate(() => { window.recommendQA.useUI.getState().setView('library'); window.recommendWorkers.fail = true })
    await page.locator('[data-recommend-entry]').click()
    await page.locator('[data-recommend-start]').click()
    await page.waitForFunction(() => !document.querySelector('[data-recommend-start]')?.disabled)
    check(`${width}: Worker failure offers retry without a result`, await page.locator('[data-recommend-result]').count() === 0)
    if (boundaries) {
      await page.evaluate(() => { window.recommendWorkers.fail = false })
      await page.locator('[data-recommend-start]').click()
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await page.waitForFunction(() => window.recommendWorkers.active === 0)
      check('simulated page hiding cancels the pending search', await page.locator('[data-recommend-start]').isDisabled())
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')) })
      const asset = (await readdir('dist/assets')).find(name => /^compute\.worker-.*\.js$/.test(name))
      assert.ok(asset, 'build the project before the boundary audit')
      const built = await page.evaluate(async asset => {
        const { recommendationSnapshot, recommendationContext } = await import('/src/ui/codex/recommendationEngine.ts')
        const g = window.recommendQA.runtime.game, expected = recommendationContext(g)
        return new Promise((resolve, reject) => {
          const worker = new Worker('/dist/assets/' + asset, { type: 'module', name: 'recommendation' })
          const timer = setTimeout(() => { worker.terminate(); reject(new Error('built worker timeout')) }, 30_000)
          worker.onerror = error => { error.preventDefault(); clearTimeout(timer); worker.terminate(); reject(new Error(error.message)) }
          worker.onmessage = ({ data }) => {
            if (!data.result && !data.error) return
            clearTimeout(timer); worker.terminate()
            resolve({ context: data.result?.context === expected, candidates: data.result?.candidates.length ?? 0 })
          }
          worker.postMessage({ snapshot: recommendationSnapshot(g), target: { kind: 'generator', elements: ['fire'] } })
        })
      }, asset)
      check('production compute Worker returns usable suggestions for the native context', built.context && built.candidates > 0)
    }
    await context.close()
    console.log(JSON.stringify({ width, height, locale, fontScale, checks: checks.length }))
  }
  check('no uncaught browser exceptions', errors.length === 0)
} catch (error) {
  const page = browser.contexts().at(-1)?.pages().at(-1)
  if (page) {
    await page.screenshot({ path: path.join(out, `${engine}-failure.png`) }).catch(() => {})
    await writeFile(path.join(out, `${engine}-failure.txt`), await page.locator('body').innerText().catch(() => 'Page unavailable'))
  }
  throw error
} finally {
  await writeFile(path.join(out, `${engine}${boundaries ? '-boundaries' : ''}-results.json`), JSON.stringify({ engine, realDevices: 0, sizes, checks, errors, measurements }, null, 2))
  await browser.close()
}
console.log(JSON.stringify({ engine, checks: checks.length, errors, out }))
