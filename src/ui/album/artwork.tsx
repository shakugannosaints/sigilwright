import { renderToStaticMarkup } from 'react-dom/server'
import type { AlbumEntry } from '../../core/economy/types'
import type { SigilDoc } from '../../core/sigil/types'
import { fmtQuality } from '../../core/math/format'
import { t } from '../../i18n'
import { SIGIL_APPEARANCE as A } from '../sigil/appearance'
import { bitmapIdentity, BitmapContents, nestedBitmaps, rasterSvg, svgImage, type Bitmap } from '../sigil/bitmap'
import { INS_BAND, INS_VIEW_R, InscriptionRing } from '../sigil/InscriptionRing'
import { buildNestedDrawing } from '../sigil/nested'
import { curvesPath, packNestedPaint, rayFadeRange, shapeGeom, SigilVector, STUDIO_RAY_FADE } from '../sigil/render'
import { NestedTileClient } from '../sigil/tile-client'
import type { PaintPath, PaintPlan } from '../sigil/tile-plan'
import { coloredPaths } from '../sigil/inkDrawing'
import { spatialDrawing, spatialProjection } from '../../core/spatial/drawing'
import { circlePoints, v3 } from '../../core/spatial/math'

export const ALBUM_EXPORT_PIXELS = 2048
const ART_VERSION = 'album-art-2'
const check = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Artwork cancelled', 'AbortError') }

/** Capture a finite drawing DAG before asynchronous work; no analysis or save writes. */
export function albumArtwork(doc: SigilDoc, lookup: (id: string) => SigilDoc | undefined) {
  const nested = buildNestedDrawing(doc.shapes, lookup), packed = packNestedPaint(nested)
  let extent = doc.ins?.text ? Math.max(INS_VIEW_R, INS_BAND.outer + Math.abs(doc.ins.offset ?? 0) + INS_BAND.h * (doc.ins.size ?? 1) * 1.5) : 1
  const paths: PaintPath[] = [{ d: curvesPath([{ t: 'circle', c: { x: 0, y: 0 }, r: 1 }]), fade: null,
    ink: A.inkToken, opacity: A.thumbWardOpacity, width: A.thumbWardStroke }]
  if(doc.dimension===3) {
    const drawing=spatialDrawing(doc,lookup)
    for(const p of drawing.paths)paths.push({d:p.points.map((q,i)=>{const s=spatialProjection(q);return `${i?'L':'M'}${s.x},${s.y}`}).join(''),fade:null,ink:p.color??A.inkToken,opacity:p.guide?.3:.85,width:1})
    for(const s of drawing.spheres){const c=spatialProjection(s.c);paths.push({d:curvesPath([{t:'circle',c,r:s.r}]),fade:null,ink:'--ley',opacity:.55,width:1})
      for(const n of [v3(0,1,0),v3(1,0,0)])paths.push({d:circlePoints({c:s.c,r:s.r,n}).map((q,i)=>{const p=spatialProjection(q);return `${i?'L':'M'}${p.x},${p.y}`}).join(''),fade:null,ink:'--ley',opacity:.3,width:1})}
  }
  for (const s of doc.shapes) {
    const g = shapeGeom(s.prim, s.p)
    if (!g) continue
    const fade = rayFadeRange(g.curves, STUDIO_RAY_FADE)
    extent = Math.max(extent, g.extent, fade?.to ?? 0)
    paths.push({ d: curvesPath(g.curves), fade, ink: s.guide ? '--ley' : A.inkToken,
      opacity: s.guide ? A.thumbGuideOpacity : A.thumbActiveOpacity, width: 1, ...(s.guide ? { dash: [.04, .04] } : {}) })
    paths.push(...coloredPaths(s))
  }
  const defs = new Map(packed.definitions.map(d => [d.key, d]))
  for (const n of packed.roots) extent = Math.max(extent, Math.hypot(n.c.x, n.c.y) + Math.abs(n.r) * (defs.get(n.ref)?.extent ?? 0))
  // Padding is outside the complete ray fade and all finite geometry.
  const frame = { radius: extent * 1.07 + .04, rayFade: STUDIO_RAY_FADE }
  const root = 'album-root'
  const plan: PaintPlan = { roots: [{ id: root, ref: root, c: { x: 0, y: 0 }, r: 1, rot: 0 }, ...packed.roots],
    definitions: [{ key: root, depth: 0, paths, extent, children: [] }, ...packed.definitions] }
  const identity = JSON.stringify([ART_VERSION, A.version, bitmapIdentity(doc), ...nested.definitions.map(d => [d.key, bitmapIdentity(d.doc)])])
  const captured=new Map<string,SigilDoc>()
  if(doc.dimension===3){const pending=[doc];while(pending.length){const d=pending.pop()!;for(const o of d.spatial?.objects??[])if(o.kind==='planar'||o.kind==='reference'){const id=`d${o.p.did}`,child=lookup(id);if(child&&!captured.has(id)){captured.set(id,child);pending.push(child)}}for(const s of d.shapes)if(s.prim==='sub'){const id=`d${s.p.did}`,child=lookup(id);if(child&&!captured.has(id)){captured.set(id,child);pending.push(child)}}}}
  return { doc, nested, plan, frame, identity:doc.dimension===3?`${identity}|${bitmapIdentity(plan)}`:identity,lookup:(id:string)=>captured.get(id) }
}
export type AlbumArtwork = ReturnType<typeof albumArtwork>

// Album images share one serial queue and one idle-released Worker. A grid never
// spawns a Worker per card; unmounted / resized requests cancel before allocation.
let tail: Promise<unknown> = Promise.resolve(), client: NestedTileClient | undefined, idle: ReturnType<typeof setTimeout> | undefined
const dispose = () => { client?.dispose(); client = undefined }
if (import.meta.hot) import.meta.hot.dispose(() => { clearTimeout(idle); dispose() })

export function renderAlbumArtwork(art: AlbumArtwork, pixels: number, colors: Map<string, string>, signal?: AbortSignal): Promise<Bitmap> {
  if (!Number.isInteger(pixels) || pixels < 1 || pixels > ALBUM_EXPORT_PIXELS) return Promise.reject(new RangeError('Artwork resolution out of range'))
  const job = tail.catch(() => undefined).then(async () => {
    check(signal)
    clearTimeout(idle)
    const stroke = Math.max(1, pixels / 640 * 1.6), ppu = pixels / (2 * art.frame.radius)
    // Older browsers keep the finite bitmap DAG rather than expanding a live SVG.
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof OffscreenCanvas.prototype.transferToImageBitmap !== 'function') {
      const layers = await nestedBitmaps(art.nested, colors, { ppu, stroke, opacity: A.nestedThumbOpacity, signal, version: art.identity, scalingStroke: true })
      return rasterSvg(renderToStaticMarkup(<SigilVector doc={art.doc} size={pixels} stroke={stroke} frame={art.frame}
        nestedContent={<BitmapContents layers={layers} />} drawingLookup={art.lookup} drawingVersion={art.identity} />), pixels, colors, signal)
    }
    const ink = colors.get(A.inkToken) || A.fallbackInk
    // Exhibition lines scale with their sub-sigil. Screen-space editor strokes
    // otherwise merge thousands of tiny nested details into a solid gold patch.
    const plan: PaintPlan = { ...art.plan, definitions: art.plan.definitions.map((d, i) => i ? { ...d,
      paths: d.paths.map(p => ({ ...p, scalingStroke: true })) } : { ...d,
      paths: d.paths.map(p => ({ ...p, ink: colors.get(p.ink!) || p.ink || ink, width: p.width! * stroke,
        ...(p.dash ? { dash: p.dash.map(x => x * ppu) } : {}) })) }) }
    let canvas: HTMLCanvasElement | undefined
    try {
      client ??= new NestedTileClient()
      canvas = document.createElement('canvas'); canvas.width = canvas.height = pixels
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Artwork canvas unavailable')
      await client.paint({ plan, view: { width: pixels, height: pixels, ox: pixels / 2, oy: pixels / 2, ppu, dpr: 1 },
        ink, opacity: A.nestedThumbOpacity, stroke }, (tile, image) => {
        check(signal)
        ctx.drawImage(image, tile.x, tile.y, tile.width, tile.height)
      }, signal, 20000)
      check(signal)
      if (art.doc.ins?.text) {
        const r = art.frame.radius
        const markup = renderToStaticMarkup(<svg width={pixels} height={pixels} viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`}>
          <g transform="scale(1,-1)"><InscriptionRing spec={art.doc.ins} stroke={stroke * .9} /></g></svg>)
        const ins = new Image(); ins.src = svgImage(markup, colors)
        try { await ins.decode(); check(signal); ctx.drawImage(ins, 0, 0) } finally { ins.src = '' }
      }
      check(signal)
      // Encoding a dense large image also yields; toDataURL would block the UI.
      const blob = await new Promise<Blob>((resolve, reject) => canvas!.toBlob(b => b ? resolve(b) : reject(new Error('Artwork encode failed')), 'image/png'))
      check(signal)
      const href = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error ?? new Error('Artwork read failed'))
        reader.readAsDataURL(blob)
      })
      check(signal)
      return { href, pixels, span: art.frame.radius }
    } catch (error) {
      if (!signal?.aborted) dispose()
      throw error
    } finally {
      if (canvas) canvas.width = canvas.height = 0
      idle = setTimeout(dispose, 1500)
    }
  })
  tail = job.then(() => undefined, () => undefined)
  return job
}

/** A presentation plate, rendered afresh from curves rather than upscaled previews. */
export async function albumSnapshot(entry: AlbumEntry, art: AlbumArtwork, colors: Map<string, string>, signal?: AbortSignal): Promise<Blob> {
  check(signal)
  const bitmap = await renderAlbumArtwork(art, 1792, colors, signal)
  await document.fonts.ready
  check(signal)
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = ALBUM_EXPORT_PIXELS
  const image = new Image(); image.src = bitmap.href
  try {
    await image.decode(); check(signal)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Snapshot canvas unavailable')
    ctx.fillStyle = colors.get('--bg-0') || '#0b0e1a'; ctx.fillRect(0, 0, 2048, 2048)
    ctx.strokeStyle = colors.get(A.inkToken) || A.fallbackInk; ctx.lineWidth = 2; ctx.globalAlpha = .3
    ctx.strokeRect(48, 48, 1952, 1952); ctx.globalAlpha = 1
    ctx.drawImage(image, 128, 72)
    ctx.textAlign = 'center'; ctx.fillStyle = colors.get(A.inkToken) || A.fallbackInk
    ctx.font = '44px "SW Serif", serif'; ctx.fillText(entry.name, 1024, 1908, 1720)
    ctx.globalAlpha = .75; ctx.font = '26px "SW Sans", sans-serif'
    ctx.fillText(`${t('album.title')} · ${t(`album.stage.${entry.stage ?? 3}`)} · P ${fmtQuality(entry.P)}`, 1024, 1956, 1720)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Snapshot encode failed')), 'image/png'))
    check(signal)
    return blob
  } finally { image.src = ''; canvas.width = canvas.height = 0 }
}
