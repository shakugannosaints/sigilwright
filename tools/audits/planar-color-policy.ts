/** Legal drawing operations for calibration. No receipts, money or research are supplied. */
import type { Game } from '../../src/core/economy/game'
import { BOUNDARY_PAINT_ID, editPaint } from '../../src/core/paint/edit'
import { assertPaintEdit } from '../../src/core/paint/progression'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type ElementId, type SigilDoc } from '../../src/core/sigil/types'
import { fireStack, goldenStack } from '../simulator/growth-designs'

export function colorCalibrationDoc(g: Game, doc: SigilDoc, element: ElementId, amplifier = false): SigilDoc {
  const ctx = g.ctx().paint
  if (!ctx) return doc
  const color = amplifier ? 'fire' : element
  if (!ctx.colors.includes(color)) return doc
  assertPaintEdit(ctx, 'stroke', color)
  let next = editPaint(doc, [...doc.shapes.filter(s => !s.guide).map(s => s.id), BOUNDARY_PAINT_ID], ctx, { color })
  // An adjacent equal pair and a distinct pair share one instance quota.
  // Whole-circle strokes are valid before/after the dedicated band tool.
  const rings = next.shapes.filter(s => s.prim === 'circle' && !s.guide).sort((a, b) => a.p.r - b.p.r)
  if (amplifier && ctx.laws.includes('ampFollow') && ctx.colors.includes('water') && rings.length >= 3)
    next = editPaint(next, [rings.at(-1)!.id], ctx, { color: 'water' })
  return next
}

/** Spatially separated complete units give symmetry evidence. Dense concentric
 * sources remain an alternative: neither family is assumed to be better. */
export function colorOrbit(g: Game, element: 'fire' | 'aether', count: number): SigilDoc | undefined {
  const ctx = g.ctx().paint
  if (!ctx?.colors.includes(element) || !ctx.laws.includes('symmetry')) return
  let doc = emptyDoc()
  doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .94 }).doc
  for (let i = 0; i < count; i++) {
    const a = i * 2 * Math.PI / count, cx = .6 * Math.cos(a), cy = .6 * Math.sin(a)
    doc = addShape(doc, 'circle', { cx, cy, r: .22 }).doc
    doc = addShape(doc, element === 'fire' ? 'tri' : 'pent', { cx, cy, R: .16, rot: a }).doc
  }
  doc = colorCalibrationDoc(g, doc, element)
  // Correctly positioned arcs distinguish ring correspondence from uniform paint.
  if (ctx.tools?.includes('section')) {
    doc = editPaint(doc, [doc.shapes[0].id], ctx, {})
    const half = Math.atan2(.16, .6 - .16) / (2 * Math.PI)
    for (let i = 0; i < count; i++) {
      const start = ((i / count - half) % 1 + 1) % 1, end = start + 2 * half
      for (const [from, to] of end <= 1 ? [[start, end]] : [[start, 1], [0, end - 1]])
        doc = editPaint(doc, [doc.shapes[0].id], ctx, { color: element, from, to })
    }
  }
  return doc
}

export const REFERENCE_BUDGETS = {
  ordinary: [4, 8, 12], skilled: [4, 8, 12, 18, 24, 30], dense: [4, 8, 12, 24, 48, 72, 96, 144],
} as const

/** Post-graduation alternative: smaller references trade area for settled load,
 * while an enclosing harmonic frame gives actual nesting/harmony evidence.
 * Every candidate is editable and competes with the ordinary .95-radius tree. */
export function optimizedColorSample(g: Game, element: 'fire'|'aether', references: number, radius: number): string[] {
  const length=Math.min(36,Math.floor(g.stats.get('ins.slots')))
  const save=(doc:SigilDoc,depth:number)=>{
    if(length>=3)doc={...doc,ins:{text:element==='fire'?`A${'B'.repeat(length-2)}C`:`Q${'R'.repeat(length-2)}S`}}
    doc=colorCalibrationDoc(g,doc,element)
    const id=g.createDesign(`优化样机 · ${element}/${references}/${radius}/${depth}`,doc)
    for(let pass=0;pass<3;pass++)g.notice(g.analysisFor(id)!)
    return id
  }
  const ids=[save(element==='fire'?fireStack(3):goldenStack(2),0)]
  for(let depth=1;depth<=g.economicSubDepth();depth++){
    let doc=element==='fire'?fireStack(2):goldenStack(1)
    const n=element==='fire'?6:5
    for(let i=0;i<references;i++)doc=addShape(doc,'sub',{did:Number(ids.at(-1)!.slice(1)),cx:0,cy:0,r:radius,rot:i*2*Math.PI/(n*references)}).doc
    ids.push(save(doc,depth))
  }
  return ids
}
