/** Pre-branch receipt snapshot. Never register these as new purchases. */
import { PAINT_LAWS } from './types'
import type { ElementId } from '../sigil/types'
import { elementBases } from '../elements'
import { EXTENDED_FUSED_ELEMENTS, TERNARY_ELEMENTS } from '../sigil/types'

export type PaintSky = 'paintDust' | 'paintCrown' | 'paintSeal'
export type PaintTool = 'stroke' | 'section' | 'fill' | 'band' | 'confluence'
export interface PaintStar {
  id: string; sky: PaintSky; requires: string[]; research: string[]
  receipts: Record<string, number>; tool?: PaintTool; grade?: number
  x: number; y: number
}
const colorReceipt = (e: ElementId) => e === 'fire' ? 'r.coating.entry' : 'r.coating.color.' + e
export const LEGACY_PAINT_STARS: PaintStar[] = []
const add = (sky: PaintSky, key: string, requires: string[], receipts: Record<string, number>,
  research: string[] = [], extra: Partial<Pick<PaintStar, 'tool' | 'grade'>> = {}) => {
  const i = LEGACY_PAINT_STARS.filter(s => s.sky === sky).length
  const s: PaintStar = { id: 's.' + sky + '.' + key, sky, requires, receipts, research,
    x: i === 0 ? 500 : 100 + ((i - 1) % 5) * 200, y: i === 0 ? 65 : 190 + Math.floor((i - 1) / 5) * 105, ...extra }
  LEGACY_PAINT_STARS.push(s); return s.id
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

const amp = add(seal, 'ampCapacity', [ring], { 'r.coating.law.ampCapacity': 1 }, ['r.amplifier'])
add(seal, 'ampFollow', [amp], { 'r.coating.law.ampFollow': 1 })
const q4 = quota(seal, 4, [q3, ring]), q5 = quota(seal, 5, [q4])
const f5 = refine(seal, 5, ['s.paintCrown.refine4', q4]); refine(seal, 6, [f5, q5])

// Appended after all original positions; no earlier chart is moved.
for (const color of [...EXTENDED_FUSED_ELEMENTS, ...TERNARY_ELEMENTS])
  add(seal, color, [fusion, ...(elementBases(color) ?? []).map(e=>e==='fire'?entry:'s.paintDust.'+e)],
    { [colorReceipt(color)]:1 }, ['r.elements.sample.'+color])

