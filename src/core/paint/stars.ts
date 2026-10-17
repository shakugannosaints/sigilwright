import type { GameState, StarSky } from '../economy/types'
import { PAINT_LAWS, paintCoefficient, type PaintLaw } from './types'
import { LEGACY_PAINT_STARS } from './legacy-stars'
import { PAINT_STARS } from './star-definitions'
export { PAINT_STARS } from './star-definitions'

export type PaintSky = 'paintDust' | 'paintCrown' | 'paintSeal'
export type PaintTool = 'stroke' | 'section' | 'fill' | 'band' | 'confluence'
export type PaintStage = 'iv0' | 'iv1' | 'iv2' | 'v0' | 'v1' | 'vi0' | 'vi1' | 'vi2' | 'post' | 'extreme'
export interface PaintStar {
  id: string; sky: PaintSky; branch: 'source' | 'structure' | 'reference' | 'amplifier' | 'quota'
  stage: PaintStage; tier: number; requires: string[]; research: string[]; flags: string[]
  receipts: Record<string, number>; targets: Partial<Record<PaintLaw, number>>
  tool?: PaintTool; grade?: number; x: number; y: number
}
export const paintStar = (id: string) => PAINT_STARS.find(s => s.id === id)
export const paintStarParams = (id: string) => {
  const star = paintStar(id), value = star && Object.values(star.targets)[0]
  return {v:value === undefined ? '' : String(Number(value.toFixed(4))), budget:star?.grade ? [8,12,18,26,36,48][star.grade-1] : ''}
}
export const isPaintSky = (sky: StarSky): sky is PaintSky => ['paintDust','paintCrown','paintSeal'].includes(sky)
const lawReceipt = (law: PaintLaw) => law === 'core' ? 'r.coating.entry' : 'r.coating.law.' + law
const putReceipts = (s: GameState, receipts: Record<string, number>) => {
  for (const [id, level] of Object.entries(receipts)) {
    if (!s.research.includes(id)) s.research.push(id)
    s.researchLv[id] = Math.max(s.researchLv[id] ?? 0, level)
    if (!s.researchHistory.includes(id)) s.researchHistory.push(id)
  }
}
export function applyPaintStar(s: GameState, id: string): void {
  const star = paintStar(id)
  if (!star) return
  putReceipts(s, star.receipts)
  for (const [law, target] of Object.entries(star.targets))
    s.flags['coating.target.' + law] = Math.max(s.flags['coating.target.' + law] ?? 0, target)
  for (const law of PAINT_LAWS) if (s.research.includes(lawReceipt(law))) s.rules['paint.' + law] = 'mastered'
}
/** Preserve paid per-law floors, including future-law prepayment, without granting its license. */
export function migratePaintStars(s: GameState): void {
  if (!s.flags['fix.paintBranches']) {
    // Replay the former common-refinement receipts before converting the entitlement.
    for (const id of s.stars) {
      const old = LEGACY_PAINT_STARS.find(star => star.id === id)
      if (old) putReceipts(s, old.receipts)
    }
    if (!s.flags['fix.paintStars'] && s.research.includes('r.coating.entry')) {
      s.flags['coating.legacyTools'] = 1
      const stages = ['r.spiral','r.ley','r.ley2','r.sub.full','r.sub.follow3','r.sub.follow4']
      s.flags['coating.legacyGrade'] = Math.max(s.flags['coating.legacyGrade'] ?? 1,
        stages.reduce((n,id,i) => s.research.includes(id) ? i + 1 : n, 1))
      putReceipts(s, Object.fromEntries(['section','fill','band','confluence'].map(t => ['r.coating.tool.' + t,1])))
      putReceipts(s, {'r.coating.law.coreRegion':1})
    }
    for (const law of PAINT_LAWS) {
      const level = s.researchLv['r.coating.refine.' + law] ?? 0
      if (level > 0 || s.research.includes(lawReceipt(law))) {
        const floor = paintCoefficient({version:1,mode:'planar',grade:6,budget:48,colors:[],laws:[],levels:{[law]:level}},law)
        s.flags['coating.legacy.' + law] = Math.max(s.flags['coating.legacy.' + law] ?? 0, floor)
      }
    }
    // Only equivalent paid rights light new nodes. Unpurchased colors/laws stay locked.
    for (const star of PAINT_STARS) {
      const license = Object.keys(star.receipts).some(id => id === 'r.coating.entry' || id.startsWith('r.coating.law.'))
      const owned = Object.entries(star.receipts).every(([id,level]) =>
        (s.research.includes(id) ? s.researchLv[id] ?? 1 : 0) >= level)
        && (license || Object.entries(star.targets).every(([law,target]) => (s.flags['coating.legacy.' + law] ?? 0) + 1e-12 >= target))
      if (owned) {
        if (!s.stars.includes(star.id)) s.stars.push(star.id)
        if (!s.starHistory.includes(star.id)) s.starHistory.push(star.id)
      }
    }
    s.flags['fix.paintBranches'] = 1
    s.flags['fix.paintStars'] = 1
  }
  for (const id of s.stars) applyPaintStar(s,id)
}
export function paintTools(s: Pick<GameState, 'research' | 'flags'>): PaintTool[] {
  if (!s.research.includes('r.coating.entry')) return []
  if (s.flags['coating.legacyTools']) return ['stroke','section','fill','band','confluence']
  return ['stroke' as const,...(['section','fill','band','confluence'] as const).filter(tool => s.research.includes('r.coating.tool.' + tool))]
}
export const paintLawStar = (law: PaintLaw) => PAINT_STARS.find(s => s.receipts[lawReceipt(law)])?.id
