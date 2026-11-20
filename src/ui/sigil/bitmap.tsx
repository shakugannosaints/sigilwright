import { renderToStaticMarkup } from 'react-dom/server'
import { useId } from 'react'
import { InkOverlay } from './inkDrawing'
import { SIGIL_APPEARANCE as A } from './appearance'
import { INS_VIEW_R } from './InscriptionRing'
import { buildNestedDrawing, type NestedUse } from './nested'
import { FadedPath, SigilVector, shapeGeom, STUDIO_RAY_FADE, type SigilThumbProps } from './render'
import type { SigilDoc } from '../../core/sigil/types'
import type { ThumbnailAnalysis } from './presentation'
import { encodePng } from './pngEncoder'
import { AreaOverlay } from './AreaOverlay'

const f = (x: number) => String(x)
export interface Bitmap { href: string; span: number; pixels: number }

/** Completed images only: interrupted renders never poison the shared cache. */
export class BitmapPool {
  private entries = new Map<string, Bitmap>()
  private bytes = 0
  constructor(private budget = 12 * 1024 * 1024, private limit = 128) {}
  get(key: string): Bitmap | undefined {
    const hit = this.entries.get(key)
    if (hit) { this.entries.delete(key); this.entries.set(key, hit) }
    return hit
  }
  private weight(b: Bitmap) { return b.href.length * 2 + b.pixels ** 2 * 4 }
  set(key: string, bitmap: Bitmap): void {
    const old = this.entries.get(key)
    if (old) { this.bytes -= this.weight(old); this.entries.delete(key) }
    const weight = this.weight(bitmap)
    if (weight > this.budget) return
    this.entries.set(key, bitmap); this.bytes += weight
    while (this.bytes > this.budget || this.entries.size > this.limit) {
      const key = this.entries.keys().next().value!
      this.bytes -= this.weight(this.entries.get(key)!); this.entries.delete(key)
    }
  }
  get size() { return this.entries.size }
  get retainedBytes() { return this.bytes }
}

/** One producer per visual key. Cancelling a tile releases only that tile;
 * the producer is aborted once its final consumer leaves. */
export class BitmapJobs {
  private pending = new Map<string, { controller: AbortController; promise: Promise<Bitmap>; users: number }>()
  constructor(private pool: BitmapPool) {}
  get(key: string, render: (signal: AbortSignal) => Promise<Bitmap>, signal?: AbortSignal): Promise<Bitmap> {
    if (signal?.aborted) return Promise.reject(new DOMException('Preview cancelled', 'AbortError'))
    const ready = this.pool.get(key)
    if (ready) return Promise.resolve(ready)
    let job = this.pending.get(key)
    if (!job) {
      const controller = new AbortController()
      const created = { controller, users: 0, promise: undefined as unknown as Promise<Bitmap> }
      created.promise = Promise.resolve().then(() => { check(controller.signal); return render(controller.signal) })
        .then(bitmap => { check(controller.signal); if (this.pending.get(key) === created) this.pool.set(key, bitmap); return bitmap })
        .finally(() => { if (this.pending.get(key) === created) this.pending.delete(key) })
      job = created; this.pending.set(key, job)
    }
    const current = job
    current.users++
    return new Promise((resolve, reject) => {
      let settled = false
      const release = () => {
        if (settled) return false
        settled = true; signal?.removeEventListener('abort', abort)
        if (--current.users === 0 && this.pending.get(key) === current) {
          this.pending.delete(key); current.controller.abort()
        }
        return true
      }
      const abort = () => { if (release()) reject(new DOMException('Preview cancelled', 'AbortError')) }
      signal?.addEventListener('abort', abort, { once: true })
      current.promise.then(value => { if (release()) resolve(value) }, error => { if (release()) reject(error) })
    })
  }
}

const pool = new BitmapPool()
const jobs = new BitmapJobs(pool)
export const sharedBitmap = (key: string, render: (signal: AbortSignal) => Promise<Bitmap>, signal?: AbortSignal) => jobs.get(key, render, signal)
const identities = new WeakMap<object, number>()
let nextIdentity = 0
export function bitmapIdentity(value?: object): number {
  if (!value) return 0
  let id = identities.get(value)
  if (!id) { id = ++nextIdentity; identities.set(value, id) }
  return id
}
export const cachedBitmap = (key: string) => pool.get(key)
export const keepBitmap = (key: string, bitmap: Bitmap) => pool.set(key, bitmap)

const analysisKeys = new WeakMap<ThumbnailAnalysis, string>()
/** Only fields painted by SigilVector: recalculated rates / scores are not pixels. */
export function thumbAnalysisKey(analysis?: ThumbnailAnalysis): string {
  if (!analysis) return ''
  let key = analysisKeys.get(analysis)
  if (key === undefined) {
    key = JSON.stringify([
      analysis.features.shapes.map(s => [s.id, s.active]),
      analysis.cores.filter(c => c.core.kind === 'polygon').map(c => [c.core.element, c.core.vertices]),
      analysis.ins?.counted,
    ])
    analysisKeys.set(analysis, key)
  }
  return key
}

const check = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Preview cancelled', 'AbortError') }
let rasterTail: Promise<unknown> = Promise.resolve()

export function svgImage(markup: string, colors: Map<string, string>): string {
  const svg = markup.replace(/<svg\b[^>]*>/, tag => /\bxmlns\s*=/.test(tag)
    ? tag : tag.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))
    .replace(/var\((--[\w-]+)\)/g, (match, name: string) => colors.get(name) || (name === A.inkToken ? A.fallbackInk : match))
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** Draw an SVG once, preserving non-scaling strokes at the displayed size. */
async function drawRaster(markup: string, size: number, colors: Map<string, string>, cap: number, minimum: number, signal?: AbortSignal): Promise<Bitmap> {
  check(signal)
  const pixels = Math.ceil(Math.max(minimum, Math.min(cap, size * Math.min(2, window.devicePixelRatio || 1))))
  const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement
  if (svg.localName === 'parsererror') throw new Error('preview SVG')
  svg.setAttribute('width', f(pixels))
  svg.setAttribute('height', f(pixels))
  for (const path of svg.querySelectorAll('[vector-effect="non-scaling-stroke"]')) {
    const width = Number(path.getAttribute('stroke-width'))
    if (width > 0) path.setAttribute('stroke-width', f(width * pixels / size))
  }
  const image = new Image()
  let canvas: HTMLCanvasElement | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => { image.src = ''; finish(new DOMException('Preview cancelled', 'AbortError')) }
      const finish = (error?: Error) => {
        signal?.removeEventListener('abort', abort)
        image.onload = image.onerror = null
        error ? reject(error) : resolve()
      }
      image.onload = () => finish()
      image.onerror = () => finish(new Error('preview decode'))
      signal?.addEventListener('abort', abort, { once: true })
      image.src = svgImage(new XMLSerializer().serializeToString(svg), colors)
    })
    check(signal)
    canvas = document.createElement('canvas')
    canvas.width = canvas.height = pixels
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('preview canvas')
    ctx.drawImage(image, 0, 0, pixels, pixels)
    // PNG encoding must not block interaction while dozens of nested previews
    // finish together. Keep data URLs so exported SVGs remain self-contained.
    const blob = await encodePng(canvas, signal)
    check(signal)
    const href = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      const finish = (error?: Error) => {
        signal?.removeEventListener('abort', abort)
        reader.onload = reader.onerror = reader.onabort = null
        error ? reject(error) : resolve(String(reader.result))
      }
      const abort = () => { reader.abort(); finish(new DOMException('Preview cancelled', 'AbortError')) }
      reader.onload = () => finish()
      reader.onerror = () => finish(reader.error ?? new Error('preview encode read'))
      reader.onabort = () => finish(new DOMException('Preview cancelled', 'AbortError'))
      signal?.addEventListener('abort', abort, { once: true })
      reader.readAsDataURL(blob)
    })
    check(signal)
    return { href, span: 1, pixels }
  } finally {
    image.onload = image.onerror = null; image.src = ''
    if (canvas) canvas.width = canvas.height = 0
  }
}

async function raster(markup: string, size: number, colors: Map<string, string>, cap = 1024, minimum = 4, signal?: AbortSignal): Promise<Bitmap> {
  // Decode / canvas allocations are serial; yield a frame between layers.
  // A stale job checks cancellation before allocating its image or canvas.
  const job = rasterTail.catch(() => undefined).then(async () => {
    check(signal)
    await new Promise<void>(resolve => window.setTimeout(resolve, 0))
    return drawRaster(markup, size, colors, cap, minimum, signal)
  })
  rasterTail = job.then(() => undefined, () => undefined)
  return job
}

/** Explicit output resolution for an on-demand artwork, independent of device DPR. */
export const rasterSvg = (markup: string, pixels: number, colors: Map<string, string>, signal?: AbortSignal) =>
  raster(markup, pixels, colors, pixels, pixels, signal)

/** Embed each PNG once even when a layer has hundreds of identical instances. */
export function BitmapContents({ layers }: { layers: { n: NestedUse; bitmap: Bitmap }[] }) {
  const prefix = `bmp${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  const images = new Map<Bitmap, string>()
  for (const { bitmap } of layers) if (!images.has(bitmap)) images.set(bitmap, `${prefix}-${images.size}`)
  return <>
    <defs>{[...images].map(([b, id]) => <image key={id} id={id} href={b.href} x={-b.span} y={-b.span}
      width={2 * b.span} height={2 * b.span} transform="scale(1,-1)" />)}</defs>
    {layers.map(({ n, bitmap }) => <use key={n.id} href={`#${images.get(bitmap)}`}
      transform={`translate(${f(n.c.x)} ${f(n.c.y)}) rotate(${f(n.rot * 180 / Math.PI)}) scale(${f(n.r)} ${f(n.r * (n.w ?? 1))})`} />)}
  </>
}

/**
 * Rasterize the finite nested DAG from its leaves upwards. Each parent draws
 * cached child images, so SVG <use> never expands an exponential shadow tree.
 * Scale-sensitive keys and padding keep even subpixel non-scaling strokes.
 */
export async function nestedBitmaps(plan: ReturnType<typeof buildNestedDrawing>, colors: Map<string, string>, options: {
  ppu: number; stroke?: number; opacity?: number; version?: string; signal?: AbortSignal; scalingStroke?: boolean; paper?: boolean
}): Promise<{ n: NestedUse; bitmap: Bitmap }[]> {
  const { stroke = 1, opacity = 0.5, version = '', signal, scalingStroke = false, paper = false } = options
  const byKey = new Map(plan.definitions.map(d => [d.key, d]))
  const nested = (key: string, ppu: number, consumerSignal = signal): Promise<Bitmap> => {
    check(consumerSignal)
    const actualPpu = ppu
    // Eight resolution steps per octave avoid an exponential set of products
    // of instance scales. Strokes differ by at most one eighth of an octave.
    ppu = 2 ** (Math.ceil(Math.log2(Math.max(0.5, Math.min(4096, ppu))) * 8) / 8)
    const d = byKey.get(key)!
    const cacheKey = JSON.stringify(['nested', A.version, bitmapIdentity(d.doc), key, ppu, stroke, opacity, scalingStroke ? options.ppu : 0, version, paper, [...colors]])
    const ready = pool.get(cacheKey)
    if (ready) return Promise.resolve(ready)
    const pending = sharedBitmap(cacheKey, async signal => {
      const children: { n: NestedUse; b: Bitmap }[] = []
      // Sequential traversal also bounds queued decode work across branching.
      for (const n of d.children) children.push({ n, b: await nested(n.ref, actualPpu * n.r, signal) })
      check(signal)
      const paths = d.doc.shapes.filter(s => !s.guide).flatMap(s => {
        const g = shapeGeom(s.prim, s.p)
        return g ? [{ id: s.id, g }] : []
      })
      let span = paths.reduce((s, p) => Math.max(s, p.g.extent), 1)
      for (const p of paths) for (const c of p.g.curves) if (c.t === 'ray') {
        span = Math.max(span, Math.max(STUDIO_RAY_FADE.from, Math.hypot(c.o.x, c.o.y) + 0.3) + STUDIO_RAY_FADE.span)
      }
      for (const { n, b } of children) span = Math.max(span, Math.hypot(n.c.x, n.c.y) + n.r * b.span)
      // A thin geometric sub-sigil can still have a full one-pixel stroke.
      span += (2 + stroke) / ppu
      const displaySize = 2 * span * ppu
      const markup = renderToStaticMarkup(
        <svg xmlns="http://www.w3.org/2000/svg" width={displaySize} height={displaySize} viewBox={`${-span} ${-span} ${2 * span} ${2 * span}`}>
          <g transform="scale(1,-1)" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <AreaOverlay doc={d.doc} opacity={opacity * A.nestedDepthOpacity ** d.depth} paper={paper} />
            {paths.map(p => <FadedPath key={p.id} curves={p.g.curves} stroke={A.ink} strokeOpacity={opacity * A.nestedDepthOpacity ** d.depth}
              strokeWidth={stroke * A.nestedStroke / (scalingStroke ? options.ppu : 1)} vectorEffect={scalingStroke ? undefined : 'non-scaling-stroke'} />)}
            <InkOverlay doc={d.doc} stroke={stroke * A.nestedStroke / (scalingStroke ? options.ppu : 1)} opacity={opacity * A.nestedDepthOpacity ** d.depth} scaling={scalingStroke} />
            <BitmapContents layers={children.map(({ n, b }) => ({ n, bitmap: b }))} />
          </g>
        </svg>,
      )
      const bitmap = { ...await raster(markup, displaySize, colors, 512, 4, signal), span }
      check(signal)
      return bitmap
    }, consumerSignal)
    return pending
  }
  const roots: { n: NestedUse; bitmap: Bitmap }[] = []
  for (const n of plan.roots) roots.push({ n, bitmap: await nested(n.ref, options.ppu * n.r) })
  return roots
}

/** The studio paints one composed layer rather than repeatedly blending every instance. */
export async function nestedLayerBitmap(plan: ReturnType<typeof buildNestedDrawing>, colors: Map<string, string>, options: Parameters<typeof nestedBitmaps>[2]): Promise<Bitmap | undefined> {
  if (!plan.roots.length) return undefined
  const layers = await nestedBitmaps(plan, colors, options)
  check(options.signal)
  let span = 1
  for (const { n, bitmap } of layers) span = Math.max(span, Math.hypot(n.c.x, n.c.y) + n.r * bitmap.span)
  const size = 2 * span * options.ppu
  const markup = renderToStaticMarkup(<svg xmlns="http://www.w3.org/2000/svg" width={size} height={size}
    viewBox={`${-span} ${-span} ${2 * span} ${2 * span}`}><g transform="scale(1,-1)"><BitmapContents layers={layers} /></g></svg>)
  return { ...await raster(markup, size, colors, 1024, 4, options.signal), span }
}

export async function thumbBitmap(props: SigilThumbProps, lookup: (id: string) => SigilDoc | undefined, colors: Map<string, string>, signal?: AbortSignal, version = ''): Promise<Bitmap> {
  const { doc, size = 64, stroke = 1, ward = true, inscription = true } = props
  const vr = props.frame?.radius ?? (ward && inscription && doc.ins?.text ? INS_VIEW_R : 1.12)
  const layers = await nestedBitmaps(buildNestedDrawing(doc.shapes, lookup), colors, { ppu: size / (2 * vr), stroke, signal, version, paper: props.paper })
  check(signal)
  const markup = renderToStaticMarkup(<SigilVector {...props} className={undefined} nestedContent={<BitmapContents layers={layers} />} />)
  return raster(markup, size, colors, 1024, 128, signal)
}
