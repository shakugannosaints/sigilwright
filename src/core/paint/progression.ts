import type { GameState } from '../economy/types'
import { ELEMENTS, FUSED_ELEMENTS, type ElementId } from '../sigil/types'
import { PAINT_LAWS, SPATIAL_PAINT_LAWS, type PaintContext, type PaintLaw } from './types'

export const paintGrade = (s: Pick<GameState, 'research'>): number => {
  for (const [index, name] of ['compound', 'ternary', 'solids', 'binary', 'spheres'].entries())
    if (s.research.includes('r.dimension.' + name)) return 6 - index
  return 1
}
export const paintLawResearch = (law: PaintLaw) => law === 'core' || law === 'coreRegion' ? 'r.coating.entry' : 'r.coating.law.' + law
/** Coloring follows mastered late-campaign capabilities, not ward numbers. */
export const PLANAR_PAINT_STAGES = ['r.spiral', 'r.ley', 'r.ley2', 'r.sub.full', 'r.sub.follow3', 'r.sub.follow4'] as const
export function planarPaintGrade(s: Pick<GameState, 'research' | 'flags'>): number {
  const stage = PLANAR_PAINT_STAGES.reduce((grade, id, i) => s.research.includes(id) ? i + 1 : grade, 1)
  return Math.min(6, Math.max(stage, paintGrade(s), s.flags['coating.legacyGrade'] ?? 1))
}
export const paintColorResearch = (e: ElementId) => e === 'fire' ? 'r.coating.entry' : 'r.coating.color.' + e
export function paintContext(s: Pick<GameState, 'research' | 'researchLv' | 'flags'> & Partial<Pick<GameState,'ward'>>, dimension:2|3=2): PaintContext | undefined {
  if (!s.research.includes('r.coating.entry') || dimension===3&&!s.flags.ending) return
  const spatialGrade=paintGrade(s),grade=dimension===2?planarPaintGrade(s):spatialGrade
  const capacity = Math.max(0, Math.min(dimension===3?spatialGrade-1:5, s.researchLv['r.coating.capacity'] ?? (s.research.includes('r.coating.capacity') ? 1 : 0)))
  const spatialGates:Partial<Record<PaintLaw,string>>={symmetry:'r.dimension.binary',ampFollow:'r.dimension.spheres'}
  return { version: 1, ...(dimension===2?{mode:'planar' as const}:{}), grade, budget: [8, 12, 18, 26, 36, 48][capacity],
    colors: ELEMENTS.filter(e => s.research.includes(paintColorResearch(e))&&(dimension!==3||!FUSED_ELEMENTS.includes(e as typeof FUSED_ELEMENTS[number])||s.research.includes('r.dimension.spheres'))),
    laws: (dimension===2?PAINT_LAWS:SPATIAL_PAINT_LAWS).filter(law => s.research.includes(paintLawResearch(law))&&(dimension!==3||!spatialGates[law]||s.research.includes(spatialGates[law]!))),
    levels: Object.fromEntries(PAINT_LAWS.map(law => [law, Math.min(dimension===3?spatialGrade*2:12,s.researchLv['r.coating.refine.' + law] ?? 0)])),
  }
}
