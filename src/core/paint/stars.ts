import type { GameState, StarSky } from '../economy/types'
import { PAINT_LAWS, type PaintLaw } from './types'
import type { ElementId } from '../sigil/types'
import { elementBases } from '../elements'

export type PaintSky = 'paintDust' | 'paintCrown' | 'paintSeal'
export type PaintTool = 'stroke' | 'section' | 'fill' | 'band' | 'confluence'
export interface PaintStar {
  id: string; sky: PaintSky; requires: string[]; research: string[]
  receipts: Record<string, number>; tool?: PaintTool; grade?: number
  /** Provisional fixed bill: functional staging only, not calibrated pacing. */
  cost: number; x: number; y: number
}
const colorReceipt = (e: ElementId) => e === 'fire' ? 'r.coating.entry' : 'r.coating.color.' + e
export const PAINT_STARS: PaintStar[] = []
const add = (sky: PaintSky, key: string, requires: string[], receipts: Record<string, number>,
  research: string[] = [], extra: Partial<Pick<PaintStar, 'tool' | 'grade'>> = {}) => {
  const i = PAINT_STARS.filter(s => s.sky === sky).length
  const s: PaintStar = { id: 's.' + sky + '.' + key, sky, requires, receipts, research,
    cost: (sky === 'paintDust' ? 8 : sky === 'paintCrown' ? 4 : 8) * (i + 1),
    x: i === 0 ? 500 : 100 + ((i - 1) % 5) * 200, y: i === 0 ? 65 : 190 + Math.floor((i - 1) / 5) * 105, ...extra }
  PAINT_STARS.push(s); return s.id
}
const dust = 'paintDust', crown = 'paintCrown', seal = 'paintSeal'
const entry = add(dust, 'entry', [], { 'r.coating.entry': 1 }, [], { tool: 'stroke', grade: 1 })
for (const [color, geometry] of [['earth', 'r.square'], ['water', 'r.hex'], ['wind', 'r.segment']] as const)
  add(dust, color, [entry], { [colorReceipt(color)]: 1 }, [geometry])
add(dust, 'section', [entry], { 'r.coating.tool.section': 1 }, [], { tool: 'section' })
const region = add(dust, 'region', [entry], { 'r.coating.tool.fill': 1, 'r.coating.law.coreRegion': 1 }, [], { tool: 'fill' })
const quota = (sky: PaintSky, n: number, requires: string[]) => add(sky, 'quota' + n, requires, { 'r.coating.capacity': n }, [], { grade: n + 1 })
const refine = (sky: PaintSky, n: number, requires: string[]) => add(sky, 'refine' + n, requires,
  Object.fromEntries(PAINT_LAWS.map(law => ['r.coating.refine.' + law, n * 2])))
const q1 = quota(dust, 1, [entry])
const f1 = refine(dust, 1, [entry]); refine(dust, 2, [f1, q1])

const fusion = add(crown, 'fusion', [region], { 'r.coating.law.fusionRegion': 1, 'r.coating.tool.confluence': 1 }, ['r.fusion'], { tool: 'confluence' })
for (const color of ['steam', 'magma', 'thunder', 'dust'] as const)
  add(crown, color, [fusion, ...(elementBases(color) ?? []).map(e => e === 'fire' ? entry : 's.paintDust.' + e)], { [colorReceipt(color)]: 1 })
add(crown, 'symmetry', [entry], { 'r.coating.law.symmetry': 1 }, ['r.symcap2'])
add(crown, 'reference', [entry], { 'r.coating.law.reference': 1 }, ['r.sub'])
const q2 = quota(crown, 2, [q1, fusion]), q3 = quota(crown, 3, [q2])
const f3 = refine(crown, 3, ['s.paintDust.refine2', q2]); refine(crown, 4, [f3, q3])

const ring = add(seal, 'ring', [region], { 'r.coating.tool.band': 1, 'r.coating.law.boundary': 1 }, [], { tool: 'band' })
add(seal, 'aether', [entry], { 'r.coating.color.aether': 1 }, ['r.pent'])
for (const color of ['fireWind', 'earthWater', 'fireEarthWater', 'fireEarthWind', 'fireWaterWind', 'earthWaterWind'] as const) {
  const research = ['r.dimension.' + (color === 'fireWind' || color === 'earthWater' ? 'binary' : 'ternary')]
  add(seal, color, [ring, ...(elementBases(color) ?? []).map(e => e === 'fire' ? entry : 's.paintDust.' + e)], { [colorReceipt(color)]: 1 }, research)
}
const amp = add(seal, 'ampCapacity', [ring], { 'r.coating.law.ampCapacity': 1 }, ['r.amplifier'])
add(seal, 'ampFollow', [amp], { 'r.coating.law.ampFollow': 1 })
const q4 = quota(seal, 4, [q3, ring]), q5 = quota(seal, 5, [q4])
const f5 = refine(seal, 5, ['s.paintCrown.refine4', q4]); refine(seal, 6, [f5, q5])
// These optional spatial relations still require their actual spatial geometry.
for (const [law, requires, research] of [
  ['weave', [ring], ['r.dimension.spheres']],
  ['domain', ['s.paintSeal.weave'], ['r.dimension.binaryGeometry']],
  ['link', ['s.paintSeal.weave'], ['r.dimension.link']],
  ['duality', [ring], ['r.dimension.duality']],
] as const) add(seal, law, [...requires], { ['r.coating.law.' + law]: 1 }, [...research])

export const paintStar = (id: string) => PAINT_STARS.find(s => s.id === id)
export const isPaintSky = (sky: StarSky): sky is PaintSky => sky === dust || sky === crown || sky === seal
export function applyPaintStar(s: GameState, id: string): void {
  const star = paintStar(id)
  if (!star) return
  for (const [receipt, level] of Object.entries(star.receipts)) {
    if (!s.research.includes(receipt)) s.research.push(receipt)
    s.researchLv[receipt] = Math.max(s.researchLv[receipt] ?? 0, level)
    if (!s.researchHistory.includes(receipt)) s.researchHistory.push(receipt)
  }
  for (const law of PAINT_LAWS) if (s.research.includes(law === 'core' ? 'r.coating.entry' : 'r.coating.law.' + law))
    s.rules['paint.' + law] = 'mastered'
}
/** Old purchases remain receipts; no balance, artwork or progress is consumed. */
export function migratePaintStars(s: GameState): void {
  if (!s.flags['fix.paintStars']) {
    if (s.research.includes('r.coating.entry')) {
      s.flags['coating.legacyTools'] = 1
      const oldStages = ['r.spiral', 'r.ley', 'r.ley2', 'r.sub.full', 'r.sub.follow3', 'r.sub.follow4']
      const oldSpace = ['r.dimension.spheres', 'r.dimension.binary', 'r.dimension.solids', 'r.dimension.ternary', 'r.dimension.compound']
      s.flags['coating.legacyGrade'] = Math.max(s.flags['coating.legacyGrade'] ?? 1,
        oldStages.reduce((n, id, i) => s.research.includes(id) ? i + 1 : n, 1),
        oldSpace.reduce((n, id, i) => s.research.includes(id) ? i + 2 : n, 1))
      if (!s.research.includes('r.coating.law.coreRegion')) s.research.push('r.coating.law.coreRegion')
      for (const tool of ['section', 'fill', 'band', 'confluence'])
        if (!s.research.includes('r.coating.tool.' + tool)) s.research.push('r.coating.tool.' + tool)
    }
    for (const star of PAINT_STARS) {
      const owned = Object.entries(star.receipts).every(([id, level]) =>
        (s.research.includes(id) ? s.researchLv[id] ?? 1 : 0) >= level)
      const oldTool = s.flags['coating.legacyTools'] && star.tool && ['stroke', 'section', 'fill', 'band', 'confluence'].includes(star.tool)
      // Tool-only history does not grant an unpurchased economic law.
      if (owned || oldTool && star.tool === 'section') {
        if (!s.stars.includes(star.id)) s.stars.push(star.id)
        if (!s.starHistory.includes(star.id)) s.starHistory.push(star.id)
      }
    }
    s.flags['fix.paintStars'] = 1
  }
  for (const id of s.stars) applyPaintStar(s, id)
}
export function paintTools(s: Pick<GameState, 'research' | 'flags'>): PaintTool[] {
  if (!s.research.includes('r.coating.entry')) return []
  if (s.flags['coating.legacyTools']) return ['stroke', 'section', 'fill', 'band', 'confluence']
  return ['stroke' as const, ...(['section', 'fill', 'band', 'confluence'] as const).filter(tool => s.research.includes('r.coating.tool.' + tool))]
}
export const paintLawStar = (law: PaintLaw) => PAINT_STARS.find(s => s.receipts[law === 'core' ? 'r.coating.entry' : 'r.coating.law.' + law])?.id
