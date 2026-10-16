import { ELEMENTS, type ElementId, type SigilDoc } from '../sigil/types'
import type { PaintBand } from './types'
import { validAreaPaint } from './areas'

export const MAX_PAINT_BANDS = 256
export function validDocumentPaint(doc: SigilDoc): boolean {
  if(!doc||!Array.isArray(doc.shapes)||doc.shapes.some(s=>!s)||doc.spatial&&(!Array.isArray(doc.spatial.objects)||doc.spatial.objects.some(o=>!o)))return false
  if (doc.areaPaint !== undefined && (doc.dimension === 3 || !validAreaPaint(doc.areaPaint))) return false
  if (doc.paint && (doc.paint.version !== 1 || !validPaintBands(doc.paint.bands)
    || doc.dimension === 3 && doc.paint.bands.some(b => b.from !== 0 || b.to !== 1))) return false
  return doc.shapes.every(s => s.paint === undefined || validPaintBands(s.paint))
    && (doc.spatial?.objects ?? []).every(o => o.paint === undefined || validPaintBands(o.paint)
      && (!['sphere', 'reference'].includes(o.kind) || o.paint.every(b => b.from === 0 && b.to === 1)))
}
export function validPaintBands(value: unknown): value is PaintBand[] {
  if (!Array.isArray(value) || value.length > MAX_PAINT_BANDS) return false
  let end = 0
  for (const b of value) {
    if (!b || !ELEMENTS.includes(b.color) || !Number.isFinite(b.from) || !Number.isFinite(b.to)
      || !Number.isFinite(b.strength) || b.from < end || b.from < 0 || b.to > 1 || b.to <= b.from
      || b.strength <= 0 || b.strength > 1) return false
    end = b.to
  }
  return true
}
/** One edit replaces its physical interval, rather than adding pigment. */
export function paintInterval(bands: readonly PaintBand[] | undefined, from: number, to: number,
  color?: ElementId, strength = 1): PaintBand[] {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to > 1 || to <= from
    || color && (!ELEMENTS.includes(color) || !(strength > 0 && strength <= 1))) throw new Error('paint.invalid')
  const out: PaintBand[] = []
  for (const b of bands ?? []) {
    if (b.to <= from || b.from >= to) out.push({ ...b })
    else { if (b.from < from) out.push({ ...b, to: from }); if (b.to > to) out.push({ ...b, from: to }) }
  }
  if (color) out.push({ from, to, color, strength })
  out.sort((a, b) => a.from - b.from)
  const merged: PaintBand[] = []
  for (const b of out) {
    const previous = merged.at(-1)
    if (previous && previous.to === b.from && previous.color === b.color && previous.strength === b.strength) previous.to = b.to
    else merged.push(b)
  }
  if (merged.length > MAX_PAINT_BANDS) throw new Error('paint.budget')
  return merged
}
export function paintCoverage(bands: readonly PaintBand[] | undefined, color?: ElementId, from = 0, to = 1): number {
  if (!(to > from)) return 0
  return Math.min(1, (bands ?? []).reduce((n, b) => n + (!color || b.color === color
    ? Math.max(0, Math.min(to, b.to) - Math.max(from, b.from)) * b.strength : 0), 0) / (to - from))
}
export function paintAt(bands: readonly PaintBand[] | undefined, t: number, color: ElementId): number {
  t = ((t % 1) + 1) % 1
  const b = bands?.find(b => b.from <= t && b.to > t)
  return b?.color === color ? b.strength : 0
}
export function wrappedCoverage(bands: readonly PaintBand[] | undefined, color: ElementId, center: number, width: number): number {
  center = ((center % 1) + 1) % 1
  const lo = center - width / 2, hi = center + width / 2
  return (lo < 0 ? paintCoverage(bands, color, 1 + lo, 1) * -lo : 0)
    / width + (hi > 1 ? paintCoverage(bands, color, 0, hi - 1) * (hi - 1) : 0) / width
    + paintCoverage(bands, color, Math.max(0, lo), Math.min(1, hi)) * (Math.min(1, hi) - Math.max(0, lo)) / width
}
export function correspondingCoverage(a: readonly PaintBand[] | undefined, b: readonly PaintBand[] | undefined,
  color: ElementId, angle = 0, mirror = false): number {
  return correspondingColors(a, b, color, color, angle, mirror)
}
export function correspondingColors(a: readonly PaintBand[] | undefined, b: readonly PaintBand[] | undefined,
  first: ElementId, second: ElementId, angle = 0, mirror = false): number {
  const phase = angle / (2 * Math.PI), cuts = new Set([0, 1, ...(a ?? []).flatMap(x => [x.from, x.to])])
  for (const band of b ?? []) for (const t of [band.from, band.to]) cuts.add((((mirror ? -t : t) + phase) % 1 + 1) % 1)
  const points = [...cuts].sort((a, b) => a - b)
  let value = 0
  for (let i = 1; i < points.length; i++) {
    const t = (points[i] + points[i - 1]) / 2, child = mirror ? phase - t : t - phase
    value += (points[i] - points[i - 1]) * Math.min(paintAt(a, t, first), paintAt(b, child, second))
  }
  return value
}
