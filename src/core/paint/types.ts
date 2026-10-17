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
export const REGION_PAINT_LAWS = ['coreRegion', 'fusionRegion', 'boundary'] as const
export const PAINT_LAWS = ['core', 'symmetry', 'reference', 'ampCapacity', 'ampFollow', ...REGION_PAINT_LAWS] as const
export type PaintLaw = typeof PAINT_LAWS[number]
export interface PaintContext {
  version: 1; grade: number; budget: number; colors: ElementId[]
  /** Distinguishes current planar coloring from older standalone fixture contexts. */
  mode?: 'planar'
  /** Absent in standalone geometry fixtures. */
  tools?: import('./stars').PaintTool[]
  laws: PaintLaw[]; levels: Partial<Record<PaintLaw, number>>
  /** Purchased cumulative branch targets, including protected historical floors. */
  coefficients?: Partial<Record<PaintLaw, number>>
}
export interface PaintLine {
  law: PaintLaw; score: number; gain: number; active: boolean; ids: string[]
  element?: ElementId; reason?: 'color' | 'geometry' | 'supply' | 'budget' | 'research' | 'alternative'
  /** Two transparent parts of the existing planar Color Symmetry law. */
  correspondence?:{units:number;ring:number}
  /** Equivalent area and true-perimeter scores of planar Confluence Regions. */
  fusionCoverage?:{area:number;band:number}
}
export interface PaintResult {
  version: 1; complete: boolean; used: number; budget: number; dilution: number
  lines: PaintLine[]; source: Record<string, number>; fusion: Record<string, number>
  /** Only presentation evidence was shortened; numeric settlement is complete independently. */
  linesTruncated?: boolean
  scores?:Record<string,Partial<Record<PaintLaw,number>>>
  /** Planar quota spent by effective laws; repeated structures share one charge. */
  usage?:Partial<Record<PaintLaw,number>>
  /** Undiluted/effective law evidence, retained even when detailed rows are capped. */
  quotaScores?:Partial<Record<PaintLaw,number>>
  /** Full logical counts/ranges, independent of bounded per-instance details. */
  contributionSummary?: { source: PaintContributionSummary; fusion: PaintContributionSummary }
  /** Fixed throughput multiplier and maximum added output / eligible input. */
  amplifier?: { capacity: number; follow: number }
  /** Region work may defer only coloring, without stopping ordinary production. */
  regionsComplete?: boolean
}
export interface PaintContributionSummary { count: string; min: number; max: number }
export const PAINT_LINE_LIMIT = 2048
export function trackPaintQuota(result:PaintResult,lines:PaintLine[]):void {
  if(!result.quotaScores)return
  for(const line of lines)if(line.active&&line.gain>0)
    result.quotaScores[line.law]=Math.max(result.quotaScores[line.law]??0,Math.min(1,Math.max(0,line.score)))
}
/** Keep bounded diagnostics and every law's strongest discovery evidence.
 * A presentation limit must never invalidate already settled source income. */
export function appendPaintLines(result: PaintResult, lines: PaintLine[], truncated = false): void {
  trackPaintQuota(result,lines)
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
  core: [.15, 1.95],
  symmetry: [.05,1.95], reference: [.01, .50],
  ampCapacity: [1, 13], ampFollow: [.1, 1.3],
  coreRegion: [.25, 1.25], fusionRegion: [.15, .40], boundary: [.10, .30],
}
export const PLANAR_PAINT_COEFFICIENTS:Partial<Record<PaintLaw,readonly[number,number]>>={core:[.15,1.05],coreRegion:[.15,1.05],symmetry:[.05,1.95]}
export const PAINT_CAPS = [
  [.60, .10, .10], [1.10, .18, .18], [1.60, .26, .26],
  [2.10, .34, .34], [2.60, .42, .42], [3.00, .50, .50],
] as const
export const PLANAR_PAINT_CAPS = PAINT_CAPS.map((caps,i)=>[caps[0],[.4,.5,.6,.7,.85,1][i],caps[2]] as const)
export const paintCoefficient = (ctx: PaintContext, law: PaintLaw) => {
  if (ctx.coefficients?.[law] !== undefined) return ctx.coefficients[law]!
  const [base, maximum] = (ctx.mode === 'planar' ? PLANAR_PAINT_COEFFICIENTS[law] : undefined) ?? PAINT_COEFFICIENTS[law]
  return base + (maximum - base) * Math.min(12, Math.max(0, ctx.levels[law] ?? 0)) / 12
}
export const paintCaps = (ctx: PaintContext) => {
  const i = Math.max(0, Math.min(5, ctx.grade - 1)), caps = PAINT_CAPS[i]
  return ctx.mode === 'planar' ? PLANAR_PAINT_CAPS[i] : caps
}
