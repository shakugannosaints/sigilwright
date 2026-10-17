import type { GameState } from '../economy/types'
import { ELEMENTS, type ElementId } from '../sigil/types'
import { PAINT_LAWS, paintCoefficient, type PaintContext, type PaintLaw } from './types'
import { paintTools, type PaintTool } from './stars'

export const canPaintTool = (ctx: PaintContext | undefined, tool: PaintTool): boolean => !!ctx && (!ctx.tools || ctx.tools.includes(tool))
export function assertPaintEdit(ctx: PaintContext | undefined, tool: PaintTool, color?: ElementId): void {
  if (!ctx) throw new Error('paint.editor.studyRequired')
  if (!canPaintTool(ctx, tool)) throw new Error('paint.editor.toolLocked')
  if (color && !ctx.colors.includes(color)) throw new Error('paint.editor.colorLocked')
}

export const paintLawResearch = (law: PaintLaw) => law === 'core' ? 'r.coating.entry' : 'r.coating.law.' + law
/** Historical research gates retained for old quotations and migration documentation. */
export const PLANAR_PAINT_STAGES = ['r.spiral', 'r.ley', 'r.ley2', 'r.sub.full', 'r.sub.follow3', 'r.sub.follow4'] as const
export function planarPaintGrade(s: Pick<GameState, 'research' | 'flags'> & Partial<Pick<GameState, 'researchLv'>>): number {
  return Math.min(6, Math.max(1 + (s.researchLv?.['r.coating.capacity'] ?? 0), s.flags['coating.legacyGrade'] ?? 1))
}
export const paintColorResearch = (e: ElementId) => e === 'fire' ? 'r.coating.entry' : 'r.coating.color.' + e
export function paintContext(s: Pick<GameState, 'research' | 'researchLv' | 'flags'> & Partial<Pick<GameState,'ward'>>): PaintContext | undefined {
  if (!s.research.includes('r.coating.entry')) return
  const grade=planarPaintGrade(s)
  const capacity = Math.max(0, Math.min(5, s.researchLv['r.coating.capacity'] ?? (s.research.includes('r.coating.capacity') ? 1 : 0)))
  return { version: 1, mode:'planar',tools:paintTools(s), grade, budget: [8, 12, 18, 26, 36, 48][capacity],
    colors: ELEMENTS.filter(e => s.research.includes(paintColorResearch(e))),
    laws: PAINT_LAWS.filter(law => s.research.includes(paintLawResearch(law))||law==='coreRegion'&&s.flags['coating.legacyTools']),
    levels: Object.fromEntries(PAINT_LAWS.map(law => [law, Math.min(12,s.researchLv['r.coating.refine.' + law] ?? 0)])),
    ...(s.flags['fix.paintBranches'] ? {coefficients:Object.fromEntries(PAINT_LAWS.map(law => [law, Math.max(
      // Receipt-only historical / standalone callers retain the original base.
      // A new branch always writes its explicit target, including values below that base.
      s.flags['coating.target.' + law] ?? paintCoefficient({version:1,mode:'planar',grade,budget:48,colors:[],laws:[],levels:{}},law),
      s.flags['coating.legacy.' + law] ?? 0,
      (s.researchLv['r.coating.refine.' + law] ?? 0) > 0 ? paintCoefficient({version:1,mode:'planar',grade,budget:48,colors:[],laws:[],levels:{[law]:s.researchLv['r.coating.refine.' + law]}},law) : 0,
    )]))} : {}),
  }
}
