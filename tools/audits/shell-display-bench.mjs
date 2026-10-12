import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createHash } from 'node:crypto'
const [origin, input, output] = process.argv.slice(2)
const candidate = process.argv[5] === 'after'
const repetitions = Number(process.argv[6] ?? 3), profile = process.argv[7]
assert.ok(origin && input && output, 'Usage: <origin> <save> <output>')
const code = readFileSync(input, 'utf8'), sha = data => createHash('sha256').update(data).digest('hex')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const result = { browser: 'Edge', build: process.argv[8] ? 'bundled production fixture' : 'Vite development', inputSha256: sha(code), viewport: [1280, 800], runs: [], errors: [] }
try {
  for (let run = 0; run < repetitions; run++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    await page.addInitScript(() => {
      window.workerTasks = []
      window.pngEncoders = 0; window.pngRasterAt = 0
      window.bitmapCopies = 0
      const bitmapFactory = window.createImageBitmap
      if (bitmapFactory) window.createImageBitmap = function(...args) {
        window.bitmapCopies++; window.pngRasterAt=performance.now()
        const finish=()=>{window.bitmapCopies--;window.pngRasterAt=performance.now()}
        try { return bitmapFactory.apply(this,args).finally(finish) }
        catch(error){finish();throw error}
      }
      const NativeWorker = window.Worker
      window.Worker = class extends NativeWorker {
        constructor(url, options) {
          super(url, options); this.role = options?.name
          this.addEventListener('message', ({ data }) => {
            if(this.role==='png')window.workerTasks.push({role:this.role,seq:data.seq,encoded:true,bytes:data.blob?.size,error:data.error,at:performance.now()})
            if(this.role==='png' && this.pngPending){this.pngPending--;window.pngEncoders--;window.pngRasterAt=performance.now()}
            if (data.preview) window.workerTasks.push({ role: this.role, seq: data.seq, at: performance.now(), bytes: typeof data.preview === 'string' ? data.preview.length : undefined, displayChars: data.preview.display?.length, geometryRows: data.preview.geometry?.length, pointBytes: data.preview.geometry?.reduce((sum,row)=>sum+Object.values(row.preview.points).filter(v=>ArrayBuffer.isView(v)).reduce((n,v)=>n+v.byteLength,0),0), timings: data.timings, partial: data.partial, cacheOnly: data.cacheOnly })
          })
        }
        postMessage(data, ...args) {
          if(this.role==='png'){this.pngPending=(this.pngPending??0)+1;window.pngEncoders++;window.pngRasterAt=performance.now()}
          window.workerTasks.push({ role: this.role, request: true, seq: data.seq, at: performance.now(), snapshotBytes: data.snapshot?.length, inventory: !!data.inventory })
          return super.postMessage(data, ...args)
        }
        terminate(){if(this.pngPending){window.pngEncoders-=this.pngPending;this.pngPending=0;window.pngRasterAt=performance.now()}return super.terminate()}
      }
    })
    page.on('pageerror', e => result.errors.push(e.message))
    await page.goto(process.argv[8] ? origin + process.argv[8] : origin)
    await page.waitForTimeout(1500)
    let coldCdp
    if(profile==='profile-cold'&&run===0){coldCdp=await page.context().newCDPSession(page);await coldCdp.send('Profiler.enable');await coldCdp.send('Profiler.start')}
    const coldStart = performance.now()
    await page.evaluate(async ({ code, candidate }) => {
      const modules = window.shellBenchModules
      const runtime = modules?.runtime ?? await import('/src/ui/runtime.ts'), { useUI } = modules ?? await import('/src/ui/store.ts')
      const { Game } = modules ?? await import('/src/core/economy/game.ts'), { importSave } = modules ?? await import('/src/core/save/save.ts')
      const { R } = modules ?? await import('/src/core/registry/index.ts')
      const online = candidate ? modules?.online ?? await import('/src/ui/shell/shellPreviewClient.ts') : undefined
      runtime.stopLoop()
      const g = new Game(importSave(code))
      // Frozen layouts, no automatic purchases/resets: measure the display path
      // separately, then allow native tick income without automation noise.
      for (const f of R.familiars.all()) g.setFamiliarEnabled(f.id, false)
      g.setAutomation({ supply: false, queue: [], target: '' })
      if(!runtime.replaceGame(g))throw new Error('Benchmark save replacement refused')
      useUI.setState(s => ({ view: 'blueprint', modal: null, settings: { ...s.settings, guide: false,
        music: 0, sfx: 0, performanceWarnings: false, reduceMotion: true, resourceBarCollapsed: false } }))
      const stats = { calls: {}, ms: {}, longTasks: [], frames: [], tickMs: [], tickDetails: [], tickCount: 0 }
      let tickDetails
      let rasterAt = performance.now(), encoders = 0
      const canvasData = HTMLCanvasElement.prototype.toDataURL, canvasBlob = HTMLCanvasElement.prototype.toBlob
      HTMLCanvasElement.prototype.toDataURL = function(...args) { rasterAt = performance.now(); return canvasData.apply(this, args) }
      HTMLCanvasElement.prototype.toBlob = function(callback, ...args) {
        rasterAt = performance.now(); encoders++
        return canvasBlob.call(this, value => { encoders--; rasterAt = performance.now(); callback(value) }, ...args)
      }
      let measuring = false, previous
      const traced = ['rate', 'analysisFor', 'productionShape', 'prestigePreview', 'reforgeGain', 'ascendGain', 'unityGain', 'wardProgress',
        'productionFor', 'checkUnlocks', 'observeReforgePeak', 'automationWake', 'runFamiliars', 'applyCurioFloors', 'runWeightedSupply', 'bestCurveP', 'bestQuality', 'bestNestedP']
      for (const id of traced) if (typeof g[id] === 'function') {
        const original = g[id].bind(g)
        g[id] = (...args) => { const start = performance.now(); try { return original(...args) } finally {
          const elapsed = performance.now() - start
          if (tickDetails) tickDetails[id] = (tickDetails[id] ?? 0) + elapsed
          if (measuring) { stats.calls[id] = (stats.calls[id] ?? 0) + 1; stats.ms[id] = (stats.ms[id] ?? 0) + elapsed }
        } }
      }
      const flow = Object.getOwnPropertyDescriptor(Game.prototype, 'flow').get
      Object.defineProperty(g, 'flow', { get() { const start = performance.now(); try { return flow.call(g) } finally {
        if (measuring) { stats.calls.flow = (stats.calls.flow ?? 0) + 1; stats.ms.flow = (stats.ms.flow ?? 0) + performance.now() - start }
      } } })
      new PerformanceObserver(list => { if (measuring) for (const e of list.getEntries()) stats.longTasks.push(e.duration) }).observe({ type: 'longtask', buffered: false })
      const frame = time => { if (measuring && previous !== undefined) stats.frames.push(time - previous); previous = time; requestAnimationFrame(frame) }
      requestAnimationFrame(frame)
      window.shellBench = {
        start() { for (const k of ['calls', 'ms']) stats[k] = {}; for (const k of ['longTasks', 'frames', 'tickMs', 'tickDetails']) stats[k] = []; stats.tickCount = 0; measuring = true; previous = undefined },
        stop() { measuring = false; return structuredClone(stats) },
        stars() { useUI.setState({ view: 'stars' }) },
        edit(i) { const d = g.state.designs[g.state.designOrder[i % g.state.designOrder.length]];
          const first = d.doc.shapes[0]; if (first) d.doc = { ...d.doc, shapes: [{ ...first, p: { ...first.p, cx: (first.p.cx ?? 0) + .00001 } }, ...d.doc.shapes.slice(1)] };
          d.rev++; g.invalidate(); g.bus.emit('change', undefined) },
        tickReady() { return !online || online.prepareOnlineCaches(g) },
        artReady() { return encoders === 0 && window.pngEncoders === 0 && window.bitmapCopies === 0 && performance.now() - Math.max(rasterAt,window.pngRasterAt) > 2000 },
        tick() { const start = performance.now(); tickDetails = {}; try { g.tick(.1, .1) } finally {
          stats.tickMs.push(performance.now() - start); stats.tickDetails.push(tickDetails); tickDetails = undefined; stats.tickCount++ } },
        rateCheck() { return Object.fromEntries(Object.entries(g.produce).map(([id, n]) => [id, n.toString()])) },
      }
      window.shellBench.start()
    }, { code, candidate })
    await page.waitForFunction(() => {
      const values = [...document.querySelectorAll('.res-rate')]
      return values.length > 0 && values.every(el => el.textContent !== '…')
    }, {}, { timeout: 120000 })
    const coldReadyMs = performance.now() - coldStart
    await page.waitForFunction(() => {
      const library = document.querySelector('.app-root.view-blueprint .bp-library')
      return !!library && window.shellBench.artReady()
    }, {}, { timeout: 120000, polling: 100 })
    const warmReadyMs = performance.now() - coldStart
    await page.waitForTimeout(2500)
    const phases = [{scenario:"startup",...await page.evaluate(()=>window.shellBench.stop())}]
    for (const scenario of ['blueprint-idle', 'stars-edit', 'stars-online']) {
      if (scenario !== 'blueprint-idle') await page.evaluate(() => window.shellBench.stars())
      await page.waitForTimeout(1200)
      const cdp = profile && profile!=='profile-cold' && run === 0 && scenario === (profile === 'profile-edit' ? 'stars-edit' : 'blueprint-idle') ? await page.context().newCDPSession(page) : undefined
      if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start') }
      await page.evaluate(() => window.shellBench.start())
      if (scenario === 'stars-edit') {
        for (let i = 0; i < 6; i++) { await page.evaluate(i => window.shellBench.edit(i), i); await page.waitForTimeout(500) }
      } else if (scenario === 'stars-online') {
        for (let i = 0; i < 30; i++) {
          await page.waitForFunction(() => window.shellBench.tickReady(), {}, { timeout: 120000, polling: 100 })
          await page.evaluate(() => window.shellBench.tick()); await page.waitForTimeout(100)
        }
      } else await page.waitForTimeout(3000)
      await page.waitForTimeout(500)
      const metrics = await page.evaluate(() => window.shellBench.stop())
      if (cdp) { const data = await cdp.send('Profiler.stop'); writeFileSync(output + '.profile.json', JSON.stringify(data.profile)); await cdp.detach() }
      if(coldCdp){const data=await coldCdp.send('Profiler.stop');writeFileSync(output+'.profile.json',JSON.stringify(data.profile));await coldCdp.detach();coldCdp=undefined}
      phases.push({ scenario, ...metrics })
      console.log(JSON.stringify({ run, scenario, calls: metrics.calls, longTasks: metrics.longTasks.length }))
    }
    result.runs.push({ run, coldReadyMs, warmReadyMs, phases, rates: await page.evaluate(() => window.shellBench.rateCheck()), tasks: await page.evaluate(() => window.workerTasks) })
    await page.close()
  }
  const percentile = (values, q) => { const sorted = [...values].sort((a,b) => a-b); return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length*q))] ?? 0 }
  result.summary = ['startup', 'blueprint-idle', 'stars-edit', 'stars-online'].map(scenario => {
    const phases = result.runs.flatMap(r => r.phases).filter(p => p.scenario === scenario)
    const frames = phases.flatMap(p => p.frames), tasks = phases.flatMap(p => p.longTasks)
    return { scenario, frameP95Ms: percentile(frames,.95), frameMaxMs: Math.max(0,...frames), longTasks: tasks.length,
      longTaskTotalMs: tasks.reduce((a,b)=>a+b,0), longTaskMaxMs: Math.max(0,...tasks),
      tickP95Ms: percentile(phases.flatMap(p=>p.tickMs),.95), tickMaxMs: Math.max(0,...phases.flatMap(p=>p.tickMs)),
      calls: Object.fromEntries([...new Set(phases.flatMap(p=>Object.keys(p.calls)))].map(id=>[id,phases.reduce((n,p)=>n+(p.calls[id]??0),0)])) }
  })
  result.limits = 'Three full-App browser repetitions (build mode recorded), same frozen save/layout and manual deterministic native ticks; not a Firefox or physical-device result. Traced method times are nested, do not sum them as independent CPU time.'
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify(result.summary))
} finally { await browser.close() }
