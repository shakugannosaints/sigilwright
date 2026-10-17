import { INK_IDS, inkTotal, type InkAmounts, type InkBand, type InkId, type AmplifierInkBonus } from './types'
import { shapePaths, pathPoint } from './paths'
import { dist, TAU, type V2 } from '../math/vec'
import type { Core, ShapeDef, SigilDoc, ElementId } from '../sigil/types'
import { ELEMENTS, type SigilAnalysis } from '../sigil/types'
import { ELEMENT_COLORS, elementBases } from '../elements'

// A shared colored design may serve many stages; logarithmic growth bounds its
// marginal gain without removing the existing chain's attenuation or capacity.
export const AMPLIFIER_INK_GAIN = .025
export function amplifierInkBonus(doc: SigilDoc, a: SigilAnalysis, power: number): AmplifierInkBonus | undefined {
  if (a.kind !== 'amplifier' || a.m <= 1 || power <= 0) return
  const ruleShapes = new Set(a.lines.filter(l => l.active && l.phase === 'global' && (l.ampMul ?? l.mul ?? 1) > 1).flatMap(l => l.highlight))
  const contributing = new Set(a.features.active.filter(s =>
    s.weight > 0 || ruleShapes.has(s.id)).map(s => s.id))
  const shapes = doc.shapes.filter(s => contributing.has(s.id) && !s.guide && s.prim !== 'sub' && s.ink?.length && shapePaths(s).length)
  if (!shapes.length) return
  // Each band is counted once per element, irrespective of how many rules it
  // satisfies. Colors have affinities, not independent throughput budgets.
  const bands = shapes.flatMap(s => s.ink!)
  const dose = Object.fromEntries(ELEMENTS.map(e => [e, bands.reduce((n, b) => n + inkTotal(b.amounts) * colorAffinity(b.amounts, e), 0)])) as Record<ElementId, number>
  return { dose, gain: Object.fromEntries(ELEMENTS.map(e => [e, 1 + AMPLIFIER_INK_GAIN * power * Math.log1p(dose[e])])) as Record<ElementId, number>,
    shapeIds: shapes.map(s => s.id) }
}

const BASE: Record<string, number[]> = { fire: [228, 139, 98], earth: [188, 194, 126], water: [114, 169, 228], wind: [159, 217, 200] }
const blend = (colors: number[][], weights: number[]) => [0, 1, 2].map(i => Math.exp(colors.reduce((n, c, j) => n + Math.log(Math.max(1, c[i]) / 255) * weights[j], 0)) * 255)
/** A bounded subtractive reflectance approximation, rather than screen addition. */
export const inkRGB = (id: ElementId): number[] => {
  if(BASE[id])return BASE[id]
  const bases=elementBases(id)
  return bases?blend(bases.map(x=>BASE[x]),bases.map(()=>1/bases.length)):ELEMENT_COLORS[id].slice(1).match(/../g)!.map(x=>parseInt(x,16))
}
/** Element labels and ink stocks share the pigment's actual mixed color. */
export const inkColor = (id: ElementId) => `rgb(${inkRGB(id).map(Math.round).join(',')})`
export function pigmentRGB(amounts: InkAmounts): number[] {
  const total = inkTotal(amounts)
  return total > 0 ? blend(INK_IDS.map(inkRGB), INK_IDS.map(id => (amounts[id] ?? 0) / total)) : [232, 196, 122]
}
export const pigmentColor = (amounts: InkAmounts) => `rgb(${pigmentRGB(amounts).map(n => Math.round(n)).join(',')})`
export function colorAffinity(amounts: InkAmounts, element: ElementId): number {
  const target = element === 'aether' ? [196, 174, 228] : INK_IDS.includes(element as InkId) ? inkRGB(element as InkId)
    : ELEMENT_COLORS[element].slice(1).match(/../g)!.map(x=>parseInt(x,16))
  const rgb = pigmentRGB(amounts), distance = Math.sqrt(rgb.reduce((n, v, i) => n + ((v - target[i]) / 255) ** 2, 0))
  return Math.exp(-14 * distance * distance)
}
const scaled = (a: InkAmounts, f: number): InkAmounts => Object.fromEntries(Object.entries(a).map(([id, n]) => [id, n! * f]))
export function validInkBands(raw: unknown): raw is InkBand[] {
  if (!Array.isArray(raw) || raw.length > 2048) return false
  let previous = 0
  for (const b of raw) {
    if (!b || !Number.isFinite(b.from) || !Number.isFinite(b.to) || b.from < previous - 1e-9 || b.from < 0 || b.to > 1 || b.to <= b.from || !b.amounts || Array.isArray(b.amounts)) return false
    if (Object.entries(b.amounts).some(([id, n]) => !INK_IDS.includes(id as InkId) || typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1e12) || inkTotal(b.amounts) <= 0) return false
    previous = b.to
  }
  return true
}
export function paintInterval(shape: ShapeDef, from: number, to: number, amounts?: InkAmounts): ShapeDef {
  from = Math.max(0, Math.min(1, from)); to = Math.max(from, Math.min(1, to))
  if (to - from < 1e-10 || !shapePaths(shape).length) return shape
  const old = shape.ink ?? [], cuts = [...new Set([0, 1, from, to, ...old.flatMap(b => [b.from, b.to])])].sort((a, b) => a - b)
  const bands: InkBand[] = []
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], mid = (a + b) / 2, source = old.find(v => mid >= v.from && mid < v.to)
    const inside = mid >= from && mid < to
    let ink = source ? scaled(source.amounts, (b - a) / (source.to - source.from)) : {}
    if (inside) {
      if (!amounts) ink = {}
      else for (const id of INK_IDS) ink[id] = (ink[id] ?? 0) + (amounts[id] ?? 0) * (b - a) / (to - from)
    }
    if (inkTotal(ink) > 1e-10) bands.push({ from: a, to: b, amounts: ink })
  }
  const out = { ...shape }
  if (bands.length) out.ink = bands; else delete out.ink
  return out
}
export function pigmentTotals(doc: SigilDoc): InkAmounts {
  const out: InkAmounts = {}
  for (const shape of doc.shapes) if (!shape.guide && shape.prim !== 'sub') for (const band of shape.ink ?? [])
    for (const id of INK_IDS) out[id] = (out[id] ?? 0) + (band.amounts[id] ?? 0)
  return out
}
/** Strip paint from surfaces that cannot be colored here, without mutating editor snapshots. */
export function cleanInkDoc(doc: SigilDoc): SigilDoc {
  if(doc.purpose==='processing'){doc={...doc};delete doc.purpose}
  if (!doc.shapes.some(s => s.ink && (s.guide || s.prim === 'sub'))) return doc
  return { ...doc, shapes: doc.shapes.map(s => {
    if (!s.ink || !s.guide && s.prim !== 'sub') return s
    const { ink: _ink, ...shape } = s
    return shape
  }) }
}
export function inkBill(before: SigilDoc, after: SigilDoc): Record<string, number> {
  const bill: Record<string, number> = {}
  const painted = [...before.shapes, ...after.shapes].filter(s => s.ink?.length)
  if (!painted.length) return bill
  const previousShapes = new Map(before.shapes.map(s => [s.id, s]))
  const currentShapes = new Map(after.shapes.map(s => [s.id, s]))
  const ids = new Set(painted.map(s => s.id))
  for (const id of ids) {
    const old = previousShapes.get(id), next = currentShapes.get(id)
    const a = old?.ink ?? [], b = next && !next.guide && next.prim !== 'sub' ? next.ink ?? [] : []
    const compatible = old?.prim === next?.prim && !next?.guide
    const cuts = [...new Set([0, 1, ...a.flatMap(v => [v.from, v.to]), ...b.flatMap(v => [v.from, v.to])])].sort((x, y) => x - y)
    for (let i = 1; i < cuts.length; i++) {
      const x = cuts[i - 1], y = cuts[i], mid = (x + y) / 2, pa = a.find(v => mid >= v.from && mid < v.to), pb = b.find(v => mid >= v.from && mid < v.to)
      for (const color of INK_IDS) {
        const previous = pa ? (pa.amounts[color] ?? 0) * (y - x) / (pa.to - pa.from) : 0
        const current = pb ? (pb.amounts[color] ?? 0) * (y - x) / (pb.to - pb.from) : 0
        const kept = compatible ? Math.min(previous, current) : 0
        if (previous > kept) bill['ink.raw'] = (bill['ink.raw'] ?? 0) + previous - kept
        if (current > kept) bill[`ink.${color}`] = (bill[`ink.${color}`] ?? 0) + current - kept
      }
    }
  }
  return Object.fromEntries(Object.entries(bill).filter(([, n]) => n > 1e-8))
}
export function pigmentSamples(doc: SigilDoc): { p: V2; amount: number; amounts: InkAmounts }[] {
  const samples: ReturnType<typeof pigmentSamples> = []
  for (const shape of doc.shapes) {
    const paths = shapePaths(shape)
    for (const band of shape.ink ?? []) for (const path of paths) {
      const lo = Math.max(band.from, path.offset / path.total), hi = Math.min(band.to, (path.offset + path.length) / path.total)
      if (!(hi > lo)) continue
      const part = (hi - lo) / (band.to - band.from), count = Math.max(1, Math.min(12, Math.ceil((hi - lo) * path.total / .08)))
      for (let i = 0; i < count; i++) {
        const at = lo + (hi - lo) * (i + .5) / count
        samples.push({ p: pathPoint(path, (at * path.total - path.offset) / path.length), amount: inkTotal(band.amounts) * part / count, amounts: band.amounts })
      }
    }
  }
  return samples
}
export function coreInkMultiplier(samples: ReturnType<typeof pigmentSamples>, core: Core, power: number): number {
  let dosage = 0
  const sectors = new Set<number>(), radius = Math.max(core.circumR, .015)
  for (const sample of samples) {
    const proximity = 1 / (1 + (dist(sample.p, core.center) / (radius * 1.4)) ** 2)
    const weighted = sample.amount * colorAffinity(sample.amounts, core.element) * proximity
    dosage += weighted
    if (weighted > 1e-5) sectors.add(Math.floor((((Math.atan2(sample.p.y - core.center.y, sample.p.x - core.center.x) / TAU) % 1 + 1) % 1) * 12))
  }
  return 1 + power * .2 * Math.sqrt(dosage) * (1 + .075 * sectors.size)
}
export function subInkMultiplier(doc: SigilDoc, child: SigilDoc, center: V2, radius: number, phase: number, power: number): number {
  const totals = pigmentTotals(child), childTotal = inkTotal(totals)
  if (!(childTotal > 0)) return 1
  let dose = 0
  const childColor = pigmentRGB(totals)
  for (const sample of pigmentSamples(doc)) {
    const color = pigmentRGB(sample.amounts), delta = Math.sqrt(color.reduce((n, v, i) => n + ((v - childColor[i]) / 255) ** 2, 0))
    const likeness = Math.exp(-14 * delta * delta), match = phase ? 1 - likeness : likeness
    const distance = Math.abs(dist(sample.p, center) - radius) / Math.max(radius, .025)
    dose += sample.amount * match / (1 + distance * distance)
  }
  // A finite per-boundary relation, bounded by the weaker side's investment.
  return 1 + .2 * power * Math.log1p(Math.min(dose, childTotal))
}
