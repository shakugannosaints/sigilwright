import type { ElementId } from '../sigil/types'
import type { Curve } from '../sigil/types'

/** Element identity is semantic. Display RGB and legacy pigment doses are not inputs. */
export interface PaintBand { from: number; to: number; color: ElementId; strength: number }
export interface BoundaryPaint { version: 1; bands: PaintBand[] }
/** A fill remembers real boundary paths, with snapshots for deleted dividers.
 * Snapshots are color seams only; they never enter geometric analysis. */
export interface FillEdge { shape: string; path: number; curve: Curve; from: number; to: number }
export interface RegionFill { id: number; color?: ElementId; strength: number; loops: FillEdge[][] }
export interface AreaPaint { version: 1; nextId: number; fills: RegionFill[] }
export const PAINT_LAWS = ['core', 'symmetry', 'duality', 'weave', 'domain', 'link', 'reference', 'ampCapacity', 'ampFollow'] as const
export type PaintLaw = typeof PAINT_LAWS[number]
export interface PaintContext {
  version: 1; grade: number; budget: number; colors: ElementId[]
  laws: PaintLaw[]; levels: Partial<Record<PaintLaw, number>>
}
export interface PaintLine {
  law: PaintLaw; score: number; gain: number; active: boolean; ids: string[]
  element?: ElementId; reason?: 'color' | 'geometry' | 'supply' | 'budget' | 'research'
}
export interface PaintResult {
  version: 1; complete: boolean; used: number; budget: number; dilution: number
  lines: PaintLine[]; source: Record<string, number>; fusion: Record<string, number>
  /** Only presentation evidence was shortened; numeric settlement is complete independently. */
  linesTruncated?: boolean
  scores?:Record<string,Partial<Record<PaintLaw,number>>>
  /** Fixed throughput multiplier and maximum added output / eligible input. */
  amplifier?: { capacity: number; follow: number }
}
const PAINT_LINE_LIMIT = 16384
/** Keep bounded diagnostics and every law's strongest discovery evidence.
 * A presentation limit must never invalidate already settled source income. */
export function appendPaintLines(result: PaintResult, lines: PaintLine[], truncated = false): void {
  if (truncated) result.linesTruncated = true
  if (result.lines.length + lines.length <= PAINT_LINE_LIMIT) { result.lines.push(...lines); return }
  const all = [...result.lines, ...lines], best = new Map<PaintLaw, PaintLine>()
  for (const line of all) {
    const old = best.get(line.law)
    if (!old || line.score > old.score || line.score === old.score && line.gain > old.gain) best.set(line.law, line)
  }
  const kept = all.slice(0, PAINT_LINE_LIMIT - PAINT_LAWS.length)
  for (const line of best.values()) if (!kept.includes(line)) kept.push(line)
  result.lines = kept; result.linesTruncated = true
}
export const PAINT_COEFFICIENTS: Record<PaintLaw, readonly [number, number]> = {
  core: [.15, 1.95], symmetry: [.05, 1.05], duality: [.08, 1.12],
  weave: [.03, .39], domain: [.04, .50], link: [.04, .50], reference: [.01, .50],
  ampCapacity: [1, 13], ampFollow: [.1, 1.3],
}
export const PAINT_CAPS = [
  [.60, .10, .10], [1.10, .18, .18], [1.60, .26, .26],
  [2.10, .34, .34], [2.60, .42, .42], [3.00, .50, .50],
] as const
export const paintCoefficient = (ctx: PaintContext, law: PaintLaw) => {
  const [base, maximum] = PAINT_COEFFICIENTS[law]
  return base + (maximum - base) * Math.min(12, Math.max(0, ctx.levels[law] ?? 0)) / 12
}
export const paintCaps = (ctx: PaintContext) => PAINT_CAPS[Math.max(0, Math.min(5, ctx.grade - 1))]
