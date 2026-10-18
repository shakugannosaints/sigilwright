import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { executeTestCode } from '../../src/content/testing/cheats'
import { buildNestedDrawing } from '../../src/ui/sigil/nested'
import { packNestedPaint } from '../../src/ui/sigil/render'
import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import { tileLayout, type PaintPlan, type PaintRequest, type PaintStats, type PaintView } from '../../src/ui/sigil/tile-plan'
import { completedFrames, frameKey } from '../../src/ui/sigil/tile-cache'

const NativeWorker = window.Worker
const audit = { workers: 0, disposals: 0, replies: [] as { kind: string; stage?: string; id: number; at: number }[],
  released: [] as { syncs: number; queries: number; maxSyncs: number; maxQueries: number }[] }
let onBatch: ((job: number) => void) | undefined
window.Worker = class extends NativeWorker {
  stopped = false
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options); audit.workers++
    this.addEventListener('message', ({ data }) => {
      audit.replies.push({ kind: data?.kind, stage: data?.stage, id: data?.id, at: performance.now() })
      if (data?.kind === 'disposed') audit.disposals++
      if (data?.kind === 'gpu-probe' && data.event === 'submit') onBatch?.(data.job)
      if (data?.kind === 'gpu-probe' && data.event === 'released') audit.released.push(data)
    })
  }
  terminate() { if (!this.stopped) { this.stopped = true; audit.workers-- }; super.terminate() }
}

const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
function controls(): PaintPlan {
  const circle = 'M-.65,.2a.45,.45 0 1,0 .9,0a.45,.45 0 1,0 -.9,0'
  return { roots: [{ id: 'a', ref: 'root', c: { x: 0, y: 0 }, r: 1, rot: .14 }], definitions: [
    { key: 'root', depth: 0, extent: 2, paths: [
      { d: circle, fade: null, ink: '#88cabc', opacity: .4, width: 1.6 },
      { d: 'M-.6,-.4L.6,-.4L0,.65Z', fade: null, ink: '#e8c47a', opacity: .6 },
      { d: 'M0,0L-1.6,1.3M0,0L1.6,.1', fade: { from: .7, to: 1.4 }, ink: '#a28cdc', opacity: .8 },
      { d: circle, fade: null, ink: '#de8273', opacity: .2, width: 3 },
    ], children: [{ id: 'b', ref: 'leaf', c: { x: .3, y: -.2 }, r: .32, rot: -.7, w: -1 }] },
    { key: 'leaf', depth: 2, extent: 1.5, paths: [{ d: circle, fade: null }, { d: 'M-.8,-.6L.8,.6', fade: null }], children: [] },
  ] }
}
const make = (view: PaintView) => { const c = document.createElement('canvas'), layout = tileLayout(view); c.width = Math.ceil(view.width * layout.ratio); c.height = Math.ceil(view.height * layout.ratio); return c }
async function until(check: () => boolean) {
  const end = performance.now() + 10000
  while (!check()) { if (performance.now() > end) throw new Error('Lifecycle did not settle'); await nextFrame() }
}
function deepPlan() {
  const g = new Game(); executeTestCode(g, 'whosyourdaddy')
  const doc = Object.values(g.state.designs).find(d => d.name === '毕业·炎生成阵')!.doc
  return packNestedPaint(buildNestedDrawing(doc.shapes, id => g.state.designs[id]?.doc))
}
function pixels(canvas: HTMLCanvasElement) {
  const copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height
  const ctx = copy.getContext('2d')!; ctx.drawImage(canvas, 0, 0)
  return ctx.getImageData(0, 0, copy.width, copy.height).data
}
async function compare(name: string, plan: PaintPlan, view: PaintView, backend: PaintRequest['backend'] = 'webgl2') {
  const request: PaintRequest = { plan, view, ink: '#e8c47a', opacity: .55, stroke: 1 }
  const expected = make(view), actual = make(view), capture = make(view), diff = make(view), layout = tileLayout(view)
  const gpu = new NestedTileClient(), reference = new NestedTileClient(), surface = gpu.attachSurface(actual)
  if (surface === undefined) throw new Error('Transferred surface unavailable')
  let gpuStats: PaintStats
  try {
    gpuStats = await gpu.present({ ...request, backend }, surface, undefined, () => {})
    await nextFrame()
    const ctx = expected.getContext('2d')!
    await reference.paint({ ...request, backend: 'canvas' }, (tile, bitmap) => ctx.drawImage(bitmap, Math.round(tile.x * layout.ratio), Math.round(tile.y * layout.ratio)))
    capture.getContext('2d')!.drawImage(actual, 0, 0)
    const a = ctx.getImageData(0, 0, expected.width, expected.height).data
    const b = capture.getContext('2d')!.getImageData(0, 0, capture.width, capture.height).data
    const image = diff.getContext('2d')!.createImageData(diff.width, diff.height)
    let sum = 0, square = 0, changedPixels = 0, inkA = 0, inkB = 0, max = 0
    const background = [17, 19, 32]
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] > 16) inkA++
      if (b[i + 3] > 16) inkB++
      let peak = 0
      for (let ch = 0; ch < 3; ch++) {
        const before = a[i + ch] * a[i + 3] / 255 + background[ch] * (1 - a[i + 3] / 255)
        const after = b[i + ch] * b[i + 3] / 255 + background[ch] * (1 - b[i + 3] / 255)
        const delta = Math.abs(before - after)
        sum += delta; square += delta * delta; max = Math.max(max, delta); peak = Math.max(peak, delta)
        image.data[i + ch] = Math.min(255, delta * 4)
      }
      image.data[i + 3] = 255
      if (peak > 8) changedPixels++
    }
    diff.getContext('2d')!.putImageData(image, 0, 0)
    const result = { name, gpuStats, mae: sum / (a.length / 4 * 3), rms: Math.sqrt(square / (a.length / 4 * 3)), max, changedPixels, pixels: a.length / 4, inkA, inkB }
    const row = document.createElement('section')
    for (const [label, canvas] of [['Canvas', expected], ['GPU', capture], ['差异 ×4', diff]] as const) { const cell = document.createElement('div'); cell.append(document.createTextNode(`${name} ${label}`), canvas); row.append(cell) }
    document.getElementById('results')!.append(row)
    const output = document.createElement('pre'); output.textContent = JSON.stringify(result); document.getElementById('results')!.append(output)
    return result
  } finally { gpu.releaseSurface(surface); gpu.dispose(); reference.dispose() }
}
Object.assign(window, { gpuCompare: async (deep = true, backend: PaintRequest['backend'] = 'webgl2') => {
  const rows = []
  for (const dpr of [1, 2]) rows.push(await compare(`controls-dpr${dpr}`, controls(), { width: 620, height: 460, ox: 310, oy: 230, ppu: 150, dpr }, backend))
  rows.push(await compare('wide-stroke-halo', { roots: [{ id: 'wide', ref: 'wide', c: { x: 2.4, y: 0 }, r: 1, rot: 0 }],
    definitions: [{ key: 'wide', depth: 0, extent: .01, children: [], paths: [{ d: 'M-.01,0a.01,.01 0 1,0 .02,0a.01,.01 0 1,0 -.02,0', width: 180, fade: null }] }] },
    { width: 620, height: 460, ox: 310, oy: 230, ppu: 150, dpr: 1 }, backend))
  const degenerate = controls()
  degenerate.definitions[0].paths.push({ d: 'M.8,-.5L.8,-.5', fade: null, ink: '#88cabc', opacity: .8, width: 3 })
  rows.push(await compare('degenerate-fallback', degenerate, { width: 620, height: 460, ox: 310, oy: 230, ppu: 150, dpr: 1 }, backend))
  if (deep) {
    const plan = deepPlan()
    rows.push(await compare('deep', plan, { width: 940, height: 740, ox: 470, oy: 370, ppu: 315, dpr: 1 }, backend))
  }
  return rows
}, gpuLifecycle: async () => {
  await until(() => audit.workers === 0); completedFrames.clear()
  const view: PaintView = { width: 940, height: 740, ox: 470, oy: 370, ppu: 315, dpr: 1 }, plan = deepPlan()
  const request: PaintRequest = { plan, view, ink: '#e8c47a', opacity: .55, stroke: 1, backend: 'webgl2' }
  const client = new NestedTileClient(), canvas = make(view), surface = client.attachSurface(canvas)!, controller = new AbortController()
  let firstPresented = 0
  const abandoned = client.present(request, surface, undefined, () => { firstPresented++; controller.abort() }, controller.signal)
  const cancelled = await abandoned.then(() => false, error => error.name === 'AbortError')
  if (!cancelled || firstPresented !== 1 || completedFrames.size) throw new Error('An incomplete GPU frame was retained')
  const changed: PaintPlan = { ...plan, cacheKey: `${plan.cacheKey}:edited`, definitions: plan.definitions.map(d => ({ ...d, paths: d.paths.map(p => ({ ...p, ink: '#88cabc' })) })) }
  const latest = { ...request, plan: changed }, fresh = await client.present(latest, surface, undefined, () => {})
  await nextFrame(); const before = pixels(canvas)
  let red = 0, green = 0
  for (let i = 0; i < before.length; i += 4) { red += before[i] * before[i + 3]; green += before[i + 1] * before[i + 3] }
  if (green <= red || !completedFrames.get(frameKey(latest)!)) throw new Error('Latest geometry did not replace the cancelled frame')
  client.releaseSurface(surface); client.dispose(); await until(() => audit.workers === 0)
  const reopened = new NestedTileClient(), nextCanvas = make(view), nextSurface = reopened.attachSurface(nextCanvas)!, at = performance.now()
  const warm = await reopened.present(latest, nextSurface, undefined, () => {})
  await nextFrame(); const after = pixels(nextCanvas), reopenWallMs = performance.now() - at
  let changedBytes = 0
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) changedBytes++
  reopened.releaseSurface(nextSurface); reopened.dispose(); await until(() => audit.workers === 0)
  const moved = { ...latest, view: { ...view, ox: view.ox + .25 } }, third = new NestedTileClient(), movedCanvas = make(moved.view), movedSurface = third.attachSurface(movedCanvas)!
  const invalidated = await third.present(moved, movedSurface, undefined, () => {})
  third.releaseSurface(movedSurface); third.dispose(); await until(() => audit.workers === 0)
  if (warm.backend !== 'cache' || warm.paths !== 0 || changedBytes || invalidated.backend !== 'webgl2') throw new Error('Native frame reuse or invalidation failed')
  const result = { cancelled, firstPresented, fresh, warm, reopenWallMs, changedBytes, invalidated, cachedFrames: completedFrames.size, retainedBytes: completedFrames.retainedBytes, workers: audit.workers, disposals: audit.disposals }
  completedFrames.clear()
  return result
}, gpuRapidCancel: async () => {
  completedFrames.clear()
  const plan = deepPlan(), view: PaintView = { width: 940, height: 740, ox: 470, oy: 370, ppu: 315, dpr: 1 }
  const client = new NestedTileClient(), canvas = make(view), surface = client.attachSurface(canvas)!, cancellations: boolean[] = []
  const request: PaintRequest = { plan, view, ink: '#e8c47a', opacity: .55, stroke: 1, backend: 'webgl2' }
  try {
    for (let i = 0; i < 3; i++) {
      const abort = new AbortController()
      const result = client.present(request, surface, undefined, () => {}, abort.signal, 15000).then(() => false, error => error.name === 'AbortError')
      const id = (client as unknown as { id: number }).id
      onBatch = job => { if (job === id) abort.abort() }
      cancellations.push(await result); onBatch = undefined
      if (completedFrames.size) throw new Error('Cancelled in-flight frame entered cache')
    }
    const fresh = await client.present(request, surface, undefined, () => {}, undefined, 15000)
    if (fresh.backend !== 'webgl2' || fresh.paths !== 3112200 || !completedFrames.size) throw new Error('Latest frame did not finish')
    client.releaseSurface(surface); client.dispose(); await until(() => audit.workers === 0)
    const resources = audit.released.at(-1)
    if (!cancellations.every(Boolean) || !resources || resources.syncs || resources.queries || resources.maxSyncs !== 1 || resources.maxQueries > 1)
      throw new Error(`In-flight GPU resources were not bounded/released: ${JSON.stringify(resources)}`)
    return { cancellations, fresh, resources, workers: audit.workers }
  } finally { onBatch = undefined; completedFrames.clear(); if (audit.workers) { client.releaseSurface(surface); client.dispose() } }
}, gpuBudget: async () => {
  const view: PaintView = { width: 620, height: 460, ox: 310, oy: 230, ppu: 200, dpr: 1 }
  const plan: PaintPlan = { roots: Array.from({ length: 32 }, (_, i) => ({ id: `${i}`, ref: 'circle', c: { x: 0, y: 0 }, r: 1, rot: 0 })),
    definitions: [{ key: 'circle', depth: 0, extent: 1, paths: [{ d: 'M-1,0a1,1 0 1,0 2,0a1,1 0 1,0 -2,0', fade: null }], children: [] }] }
  const client = new NestedTileClient(), canvas = make(view), surface = client.attachSurface(canvas)!, intervals: number[] = []
  let last = performance.now(), active = true
  const tick = (at: number) => { intervals.push(at - last); last = at; if (active) requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
  try {
    const stats = await client.present({ plan, view, ink: '#e8c47a', opacity: .55, stroke: 1, backend: 'webgl2' }, surface, undefined, () => {})
    if (stats.backend !== 'webgl2' || stats.paths !== 32 || stats.drawCalls! < 6) throw new Error('Large overlapping quads were not split by pixel work')
    const sorted = intervals.slice(1).sort((a, b) => a - b)
    return { stats, frames: sorted.length, p95: sorted[Math.floor(sorted.length * .95)], max: sorted.at(-1) }
  } finally { active = false; client.releaseSurface(surface); client.dispose() }
}, gpuAudit: audit })
