import type { ElementId } from '../sigil/types'

/** Element identity is semantic. Display RGB and legacy pigment doses are not inputs. */
export interface PaintBand { from: number; to: number; color: ElementId; strength: number }
export interface BoundaryPaint { version: 1; bands: PaintBand[] }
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
  scores?:Record<string,Partial<Record<PaintLaw,number>>>
  /** Fixed throughput multiplier and maximum added output / eligible input. */
  amplifier?: { capacity: number; follow: number }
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
