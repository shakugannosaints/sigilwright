import { SIGIL_APPEARANCE as A } from './appearance'
import { compose, expandedPaths, IDENTITY, intersectsTile, junctionPaths, tileLayout, type PaintDefinition, type PaintPlan, type PaintTile, type TileMessage, type TileRequest, type TileResponse, type Transform } from './tile-plan'
import { GpuFrameUnsupported, GpuPainter } from './gpu-painter'

const host = self as unknown as { onmessage: ((e: MessageEvent<TileMessage>) => void) | null; postMessage: (m: TileResponse, transfer?: Transferable[]) => void }
interface Scene { id: number; plan: PaintPlan; definitions: Map<string, PaintDefinition>; paths?: Map<string, Path2D> }
interface Job { request: TileRequest; scene: Scene }
let latest = 0, pending: Job | undefined, running = false, resident: Scene | undefined
let previousPaths = new Map<string, Path2D>()
const surfaces = new Map<number, { canvas: OffscreenCanvas; view?: TileRequest['view']; ratio?: number; painted?: boolean }>()
let gpu: GpuPainter | undefined, gpuUnavailable = false, gpuFailure: string | undefined
const discardPending = () => { pending?.request.cached?.bitmap.close(); pending = undefined }
// A task boundary admits newer render/cancel messages without nested timers'
// minimum delay. Keep the timer fallback for hosts without MessageChannel.
const channel = typeof self.MessageChannel === 'function' ? new self.MessageChannel() : undefined
const wakeups: (() => void)[] = []
if (channel) channel.port1.onmessage = () => wakeups.shift()?.()
const yieldTask = () => new Promise<void>(resolve => {
  if (channel) { wakeups.push(resolve); channel.port2.postMessage(null) }
  else setTimeout(resolve, 0)
})
const fadeStops = [[0, 1], [.25, .8], [.5, .45], [.75, .15], [1, 0]] as const

host.onmessage = ({ data }) => {
  if (data.kind === 'dispose') {
    latest = Infinity; discardPending()
    for (const surface of surfaces.values()) surface.canvas.width = surface.canvas.height = 0
    surfaces.clear(); gpu?.dispose(); gpu = undefined; host.postMessage({ kind: 'disposed', id: data.id }); return
  }
  if (data.kind === 'surface') { surfaces.set(data.id, { canvas: data.canvas }); return }
  if (data.kind === 'release') {
    const surface = surfaces.get(data.id)
    if (surface) { surface.canvas.width = surface.canvas.height = 0; surfaces.delete(data.id) }
    return
  }
  latest = data.id
  discardPending()
  if (data.kind === 'render') {
    if (data.plan) {
      gpu?.forgetScene()
      const reusable = new Map<string, Path2D>()
      for (const d of data.plan.definitions) for (const p of d.paths) {
        const old = previousPaths.get(p.d)
        if (old) reusable.set(p.d, old)
      }
      for (const d of data.plan.definitions) for (const p of d.areas ?? []) { const old=previousPaths.get(p.d);if(old)reusable.set(p.d,old) }
      // Drop unused strings even if this upload is cancelled before painting.
      // Never mutate the map still held by an in-flight scene.
      previousPaths = reusable
      resident = { id: data.sceneId, plan: data.plan, definitions: new Map(data.plan.definitions.map(d => [d.key, d])) }
    }
    if (!resident || resident.id !== data.sceneId) {
      data.cached?.bitmap.close()
      host.postMessage({ kind: 'error', id: data.id, message: 'Missing drawing scene' }); return
    }
    pending = { request: data, scene: resident }
  }
  if (!running) void drain()
}

async function drain() {
  running = true
  while (pending) {
    const job = pending; pending = undefined
    try { await render(job) } catch (error) {
      if (latest === job.request.id) host.postMessage({ kind: 'error', id: job.request.id, message: String(error) })
    } finally { job.request.cached?.bitmap.close() }
  }
  running = false
}

async function render({ request: job, scene }: Job) {
  const began = performance.now(), layout = tileLayout(job.view)
  const surface = job.transport === 'surface' ? surfaces.get(job.surface!) : undefined
  if (job.transport === 'surface' && !surface) throw new Error('Missing drawing surface')
  const display = surface?.canvas.getContext('2d')
  if (surface && !display) throw new Error('Drawing surface unavailable')
  if (surface && !surface.view) {
    surface.canvas.width = Math.ceil(Math.max(1, job.view.width) * layout.ratio)
    surface.canvas.height = Math.ceil(Math.max(1, job.view.height) * layout.ratio)
    const old = job.previousSurface === undefined ? undefined : surfaces.get(job.previousSurface)
    if (old?.view && old.canvas.width && old.view.ppu > 0) {
      const scale = job.view.ppu / old.view.ppu
      display!.setTransform(layout.ratio * scale / old.ratio!, 0, 0, layout.ratio * scale / old.ratio!,
        (job.view.ox - old.view.ox * scale) * layout.ratio, (job.view.oy - old.view.oy * scale) * layout.ratio)
      display!.drawImage(old.canvas, 0, 0); display!.resetTransform()
      surface.painted = old.painted
    }
    surface.view = job.view; surface.ratio = layout.ratio
  }
  if (job.cached && surface && display) {
    display.clearRect(0, 0, surface.canvas.width, surface.canvas.height); display.drawImage(job.cached.bitmap, 0, 0)
    surface.painted = true
    const ms = performance.now() - began
    host.postMessage({ kind: 'presented', id: job.id, stage: 'complete', tile: { x: 0, y: 0, width: job.view.width, height: job.view.height, pixelsW: surface.canvas.width, pixelsH: surface.canvas.height } })
    host.postMessage({ kind: 'done', id: job.id, stats: { ...job.cached.stats, backend: 'cache', paths: 0, drawCalls: 0, gpuMs: 0, overviewPaths: 0, batchWaitMs: 0, batchSubmitMs: 0, frameWaits: 0, taskWaits: 0, ms, firstContentMs: ms } })
    return
  }
  const cacheFrame = async (stats: import('./tile-plan').PaintStats) => {
    if (!surface || !job.cacheKey || latest !== job.id || typeof createImageBitmap !== 'function' || expandedPaths(scene.plan, 50000) <= 50000) return
    try {
      const bitmap = await createImageBitmap(surface.canvas)
      if (latest !== job.id) { bitmap.close(); return }
      // A successful transfer detaches this handle; close is then a no-op.
      // A failed transfer leaves ownership here and must release the pixels.
      try { host.postMessage({ kind: 'cache', id: job.id, key: job.cacheKey, bitmap, stats }, [bitmap]) }
      finally { bitmap.close() }
    } catch { /* Frame reuse is optional; a completed display remains valid. */ }
  }
  if (surface && display && job.backend !== 'canvas' && !scene.plan.junctions && !gpuUnavailable
    && (job.backend === 'webgl2' || expandedPaths(scene.plan, 50000) > 50000)) {
    const geometry = GpuPainter.geometry(scene.plan, job.ink)
    if (geometry) {
      try {
        gpu ??= new GpuPainter()
        const paintingBegan = performance.now()
        const stats = await gpu.paint({ ...job, plan: scene.plan }, geometry, () => latest === job.id, (canvas, overview) => {
          if (overview && surface.painted) return
          display.clearRect(0, 0, surface.canvas.width, surface.canvas.height)
          display.imageSmoothingEnabled = true; display.imageSmoothingQuality = 'high'
          display.drawImage(canvas, 0, 0, surface.canvas.width, surface.canvas.height)
          host.postMessage({ kind: 'presented', id: job.id, stage: overview ? 'overview' : 'complete', tile: { x: 0, y: 0, width: job.view.width, height: job.view.height, pixelsW: surface.canvas.width, pixelsH: surface.canvas.height } })
        }, !surface.painted)
        if (stats && latest === job.id) {
          stats.firstContentMs = (stats.firstContentMs ?? 0) + paintingBegan - began
          stats.ms = performance.now() - began
          surface.painted = true
          await cacheFrame(stats)
          if (latest === job.id) host.postMessage({ kind: 'done', id: job.id, stats })
        }
        return
      } catch (error) {
        // Retain the exact Canvas implementation on unsupported/lost devices.
        gpuFailure = String(error)
        if (!(error instanceof GpuFrameUnsupported)) { gpu?.dispose(); gpu = undefined; gpuUnavailable = true }
        if (latest !== job.id) return
      }
    }
  }
  const defs = scene.definitions, plan = scene.plan
  let compiledPaths = 0
  if (!scene.paths) {
    const paths = new Map<string, Path2D>()
    for (const d of plan.definitions) for (const p of d.paths) {
      if (paths.has(p.d)) continue
      let path = previousPaths.get(p.d)
      if (!path) { path = new Path2D(p.d); compiledPaths++ }
      paths.set(p.d, path)
    }
    for (const d of plan.definitions) for (const p of d.areas ?? []) if(!paths.has(p.d)){paths.set(p.d,previousPaths.get(p.d)??new Path2D(p.d));compiledPaths++}
    // A replacement retains only its own strings. An in-flight job owns its
    // original scene until it observes cancellation; no scene history grows.
    scene.paths = paths; previousPaths = paths
  }
  const paths = scene.paths
  const junctions = plan.junctions ? junctionPaths(plan.junctions, job.view).map(d => new Path2D(d)) : undefined
  const stats = { paths: 0, culled: 0, tiles: 0, pixels: layout.pixels, ms: 0, backend: 'canvas' as const, fallbackReason: gpuFailure, compiledPaths, deliveryMs: 0, yieldMs: 0, firstTileMs: 0 }
  // Canvas supersampling occurs once, directly from the original paths. The
  // Include the whole stroke halo at every DPR and export stroke width.
  let maxWidth = job.stroke * A.nestedStroke
  for (const d of plan.definitions) for (const path of d.paths) if (!path.fill)
    maxWidth = Math.max(maxWidth, path.relativeStyle ? (path.width ?? 1) * job.stroke * A.nestedStroke : path.width ?? maxWidth)
  const padding = Math.max(3, maxWidth / 2 + 1)
  const ss = 2, gutter = Math.ceil(padding * layout.ratio * ss)
  const canvas = new OffscreenCanvas(1, 1), out = new OffscreenCanvas(1, 1)
  const colorLayer = plan.definitions.some(d=>d.areas?.length)?new OffscreenCanvas(1,1):undefined, colorCtx=colorLayer?.getContext('2d')
  const ctx = canvas.getContext('2d')!, output = out.getContext('2d')!
  ctx.strokeStyle = job.ink
  const normalized = String(ctx.strokeStyle)
  const hex = /^#([\da-f]{6})$/i.exec(normalized)
  const rgb = hex ? [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) : normalized.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [232, 196, 122]
  const fadeColors = fadeStops.map(([at, alpha]) => [at, `rgba(${rgb.join(',')},${alpha})`] as const)
  // A scene repeats the same inks through many placements. Resolve their
  // constant stops once, rather than allocating RGB arrays per stroked path.
  const inkFades = new Map<string, typeof fadeColors>([[job.ink, fadeColors]])
  const inkFade = (ink: string) => {
    let colors = inkFades.get(ink)
    if (!colors) {
      const channels = /^#([\da-f]{6})$/i.exec(ink)
      colors = channels ? fadeStops.map(([at, alpha]) => [at, `rgba(${[0, 2, 4].map(i => parseInt(channels[1].slice(i, i + 2), 16)).join(',')},${alpha})`] as const) : fadeColors
      inkFades.set(ink, colors)
    }
    return colors
  }
  let slice = performance.now()
  const pause = async () => {
    const at = performance.now(); await yieldTask()
    slice = performance.now(); stats.yieldMs += slice - at
  }
  const stale = () => latest !== job.id
  const paint = (d: PaintDefinition, t: Transform, tile: PaintTile) => {
    const scale = job.view.ppu * Math.hypot(t.a, t.b)
    if (scale <= 0) return
    const k = layout.ratio * ss, p = job.view.ppu * k
    ctx.setTransform(p * t.a, -p * t.b, -(t.w ?? 1) * p * t.b, -(t.w ?? 1) * p * t.a,
      (job.view.ox + job.view.ppu * t.x - tile.x) * k + gutter,
      (job.view.oy - job.view.ppu * t.y - tile.y) * k + gutter)
    ctx.lineWidth = job.stroke * A.nestedStroke / scale
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.globalAlpha = job.opacity * A.nestedDepthOpacity ** d.depth
  }
  try {
    for (const tile of layout.tiles) {
      if (stale()) return
      canvas.width = tile.pixelsW * ss + gutter * 2; canvas.height = tile.pixelsH * ss + gutter * 2
      // Stack frames are iterators, not expanded child lists: memory is O(depth).
      const stack = [{ uses: plan.roots, i: 0, t: IDENTITY }]
      while (stack.length) {
        const f = stack[stack.length - 1]
        if (f.i >= f.uses.length) { stack.pop(); continue }
        const n = f.uses[f.i++], d = defs.get(n.ref)
        if (!d) continue
        const t = compose(f.t, n)
        if (!intersectsTile(t, d.extent, job.view, tile, padding)) { stats.culled++; continue }
        paint(d, t, tile)
        if(d.areas?.length&&colorLayer&&colorCtx) {
          colorLayer.width=canvas.width;colorLayer.height=canvas.height
          colorCtx.setTransform(ctx.getTransform())
          for(const area of d.areas){
            if(!area.color||(area.opacity??1)<1){colorCtx.globalCompositeOperation='destination-out';colorCtx.globalAlpha=1;colorCtx.fillStyle='#000';colorCtx.fill(paths.get(area.d)!,'evenodd');stats.paths++}
            if(area.color){colorCtx.globalCompositeOperation='source-over';colorCtx.globalAlpha=area.opacity??1;colorCtx.fillStyle=area.color;colorCtx.fill(paths.get(area.d)!,'evenodd');stats.paths++}
          }
          ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=d.areaOpacity ?? (A.areaOpacity*job.opacity*A.nestedDepthOpacity**d.depth);ctx.drawImage(colorLayer,0,0);ctx.restore()
        }
        // Gradient coordinates capture the current transform. Share only
        // within this placement; children and other tiles get their own brush.
        let lastFade: { ink: string; from: number; to: number; gradient: CanvasGradient } | undefined
        for (const path of d.paths) {
          // CSS variables are resolved on the main thread. Pigment's gold
          // edging shares the already resolved frame colour in every worker.
          const ink = path.ink === A.brass ? job.ink : path.ink ?? job.ink
          ctx.strokeStyle = ink
          const opacity = job.opacity * A.nestedDepthOpacity ** d.depth
          ctx.globalAlpha = path.relativeStyle ? (path.opacity ?? 1) * opacity : path.opacity ?? opacity
          const width = path.relativeStyle ? (path.width ?? 1) * job.stroke * A.nestedStroke : path.width ?? job.stroke * A.nestedStroke
          ctx.lineWidth = width / (job.view.ppu * (path.scalingStroke ? 1 : Math.hypot(t.a, t.b)))
          ctx.setLineDash((path.dash ?? []).map(x => x / (job.view.ppu * Math.hypot(t.a, t.b))))
          if (path.fade) {
            if (!lastFade || lastFade.ink !== ink || lastFade.from !== path.fade.from || lastFade.to !== path.fade.to) {
              const gradient = ctx.createRadialGradient(0, 0, path.fade.from, 0, 0, path.fade.to)
              for (const [at, color] of inkFade(ink)) gradient.addColorStop(at, color)
              lastFade = { ink, from: path.fade.from, to: path.fade.to, gradient }
            }
            ctx.strokeStyle = lastFade.gradient
          }
          if (path.fill) { ctx.fillStyle = path.fill; ctx.fill(paths.get(path.d)!) }
          else ctx.stroke(paths.get(path.d)!)
          stats.paths++
          if (performance.now() - slice > 6) {
            await pause()
            if (stale()) return
          }
        }
        if (d.children.length) stack.push({ uses: d.children, i: 0, t })
        if (performance.now() - slice > 6) {
          await pause()
          if (stale()) return
        }
      }
      if (junctions) {
        const k = layout.ratio * ss
        ctx.setTransform(k, 0, 0, k, -tile.x * k + gutter, -tile.y * k + gutter)
        ctx.fillStyle = job.ink
        for (let i = 0; i < junctions.length; i++) {
          ctx.globalAlpha = i === 0 ? .55 : .9
          ctx.fill(junctions[i]); stats.paths++
        }
      }
      out.width = tile.pixelsW; out.height = tile.pixelsH
      output.imageSmoothingEnabled = true; output.imageSmoothingQuality = 'high'
      output.drawImage(canvas, gutter, gutter, tile.pixelsW * ss, tile.pixelsH * ss, 0, 0, tile.pixelsW, tile.pixelsH)
      const delivery = performance.now()
      if (surface && display) {
        const x = Math.round(tile.x * layout.ratio), y = Math.round(tile.y * layout.ratio)
        display.clearRect(x, y, tile.pixelsW, tile.pixelsH)
        display.drawImage(out, x, y)
        host.postMessage({ kind: 'presented', id: job.id, tile })
      } else if (job.transport === 'bitmap') {
        const bitmap = out.transferToImageBitmap()
        try { host.postMessage({ kind: 'tile', id: job.id, tile, bitmap }, [bitmap]) }
        catch (error) { bitmap.close(); throw error }
      } else {
        const blob = await out.convertToBlob({ type: 'image/png' })
        if (stale()) return
        host.postMessage({ kind: 'tile', id: job.id, tile, blob })
      }
      stats.deliveryMs += performance.now() - delivery
      if (!stats.tiles) stats.firstTileMs = performance.now() - began
      stats.tiles++
      await pause()
    }
    stats.ms = performance.now() - began
    if (surface) surface.painted = true
    if (!stale()) { await cacheFrame(stats); if (!stale()) host.postMessage({ kind: 'done', id: job.id, stats }) }
  } finally { canvas.width = canvas.height = out.width = out.height = 0;if(colorLayer)colorLayer.width=colorLayer.height=0 }
}
