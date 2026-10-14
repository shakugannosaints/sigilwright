import type { ShapeDef, SigilDoc } from '../../core/sigil/types'
import { shapePaths, pathPoint } from '../../core/ink/paths'
import { pigmentRGB } from '../../core/ink/pigment'
import { SIGIL_APPEARANCE as A } from './appearance'
import type { PaintPath } from './tile-plan'
import { ELEMENT_COLORS } from '../../core/elements'

const rgb = (channels: number[]) => `rgb(${channels.map(n => Math.round(n)).join(',')})`
/** Presentation only: affinity and mixing continue to use the original RGB. */
export function pigmentAppearance(channels: number[]) {
  const c = channels.map(n => n / 255), hi = Math.max(...c), lo = Math.min(...c), delta = hi - lo
  let hue = 0
  const lightness = (hi + lo) / 2
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0
  if (delta) hue = (hi === c[0] ? ((c[1] - c[2]) / delta + 6) % 6 : hi === c[1] ? (c[2] - c[0]) / delta + 2 : (c[0] - c[1]) / delta + 4) / 6
  const l = Math.max(lightness, A.pigment.minLightness), s = Math.min(.83, saturation * A.pigment.saturationScale)
  const a = s * Math.min(l, 1 - l)
  const body = [0, 8, 4].map(n => {
    const k = (n + hue * 12) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  })
  return { halo: rgb(channels), body: rgb(body), core: rgb(body.map(n => n * (1 - A.pigment.coreWhite) + 255 * A.pigment.coreWhite)) }
}

interface InkPaintStyle { stroke?: number; opacity?: number; relativeStyle?: boolean }
const cache = new WeakMap<ShapeDef, PaintPath[]>()
export function coloredPaths(shape: ShapeDef, { stroke = 1, opacity = 1, relativeStyle = false }: InkPaintStyle = {}): PaintPath[] {
  if ((shape.paint!==undefined?!shape.paint.length:shape.guide||shape.prim==='sub'||!shape.ink?.length) || opacity <= 0) return []
  let paths = cache.get(shape)
  if (!paths) { paths = buildColoredPaths(shape); cache.set(shape, paths) }
  if (stroke === 1 && opacity === 1 && !relativeStyle) return paths
  return paths.map(p => ({ ...p, width: p.width! * stroke, opacity: p.opacity! * opacity, ...(relativeStyle ? { relativeStyle: true } : {}) }))
}

function buildColoredPaths(shape: ShapeDef): PaintPath[] {
  const out: PaintPath[] = []
  const geometry = shape.prim === 'sub' ? { ...shape, prim: 'circle', p: { cx: shape.p.cx, cy: shape.p.cy, r: shape.p.r } } : { ...shape, guide: false }
  const paths = shapePaths(geometry)
  const bands = shape.paint!==undefined ? shape.paint.map(b => ({ ...b, color: pigmentAppearance(hexChannels(ELEMENT_COLORS[b.color])), opacity: .25 + .75 * b.strength }))
    : (shape.ink ?? []).map(b => ({ ...b, color: pigmentAppearance(pigmentRGB(b.amounts)), opacity: 1 }))
  for (const band of bands) {
    const color = band.color
    for (const path of paths) {
      const lo = Math.max(band.from, path.offset / path.total), hi = Math.min(band.to, (path.offset + path.length) / path.total)
      if (!(hi > lo)) continue
      const from = (lo * path.total - path.offset) / path.length, to = (hi * path.total - path.offset) / path.length
      const a = pathPoint(path, from), b = pathPoint(path, to)
      let d = `M${a.x},${a.y}`
      if (path.curve.t === 'circle') {
        const r = path.curve.r, mid = pathPoint(path, (from + to) / 2)
        d += ` A${r},${r} 0 0,1 ${mid.x},${mid.y} A${r},${r} 0 0,1 ${b.x},${b.y}`
      } else d += ` L${b.x},${b.y}`
      out.push({ d, fade: null, ink: A.brass, opacity: A.pigment.edgeOpacity, width: A.pigment.edgeWidth },
        { d, fade: null, ink: color.body, opacity: band.opacity, width: A.pigment.width },
        { d, fade: null, ink: color.core, opacity: A.pigment.coreOpacity * band.opacity, width: A.pigment.coreWidth })
    }
  }
  return out
}
const hexChannels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const boundaryCache = new WeakMap<SigilDoc, ShapeDef>()
export function coloredBoundaryPaths(doc: SigilDoc, style: InkPaintStyle = {}): PaintPath[] {
  if (!doc.paint?.bands.length || doc.dimension === 3) return []
  let shape = boundaryCache.get(doc)
  if (!shape) { shape = { id: '$boundary', seq: 0, prim: 'circle', p: { cx: 0, cy: 0, r: 1 }, paint: doc.paint.bands }; boundaryCache.set(doc, shape) }
  return coloredPaths(shape, style)
}
export function InkOverlay({ doc, stroke = 1, opacity = 1, scaling = false, shapeOpacity }: {
  doc: SigilDoc; stroke?: number; opacity?: number; scaling?: boolean; shapeOpacity?: (shape: ShapeDef) => number
}) {
  return <g data-ink-overlay pointerEvents="none" fill="none" strokeLinecap="round" strokeLinejoin="round">{coloredBoundaryPaths(doc, { stroke, opacity }).map((p, i) => <path key={'boundary:' + i} d={p.d} stroke={p.ink} strokeOpacity={p.opacity} strokeWidth={p.width} vectorEffect={scaling ? undefined : 'non-scaling-stroke'} />)}{doc.shapes.flatMap((s, i) =>
    coloredPaths(s, { stroke, opacity: opacity * (shapeOpacity?.(s) ?? 1) }).map((p, j) =>
      <path key={`${i}:${j}`} d={p.d} stroke={p.ink} strokeOpacity={p.opacity} strokeWidth={p.width} vectorEffect={scaling ? undefined : 'non-scaling-stroke'} />))}</g>
}
