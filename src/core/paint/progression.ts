import type { GameState } from '../economy/types'
import { ELEMENTS, type ElementId } from '../sigil/types'
import { PAINT_LAWS, type PaintContext, type PaintLaw } from './types'

export const paintGrade = (s: Pick<GameState, 'research'>): number => {
  for (const [index, name] of ['compound', 'ternary', 'solids', 'binary', 'spheres'].entries())
    if (s.research.includes('r.dimension.' + name)) return 6 - index
  return 1
}
export const paintLawResearch = (law: PaintLaw) => law === 'core' ? 'r.coating.entry' : 'r.coating.law.' + law
export const paintColorResearch = (e: ElementId) => e === 'fire' ? 'r.coating.entry' : 'r.coating.color.' + e
export function paintContext(s: Pick<GameState, 'research' | 'researchLv' | 'flags'>): PaintContext | undefined {
  if (!s.flags.ending || !s.research.includes('r.coating.entry')) return
  const capacity = Math.max(0, Math.min(5, s.researchLv['r.coating.capacity'] ?? (s.research.includes('r.coating.capacity') ? 1 : 0)))
  return { version: 1, grade: paintGrade(s), budget: [8, 12, 18, 26, 36, 48][capacity],
    colors: ELEMENTS.filter(e => s.research.includes(paintColorResearch(e))),
    laws: PAINT_LAWS.filter(law => s.research.includes(paintLawResearch(law))),
    levels: Object.fromEntries(PAINT_LAWS.map(law => [law, s.researchLv['r.coating.refine.' + law] ?? 0])),
  }
}
