import '../../src/content'
import { R } from '../../src/core/registry'
import { add, dist, dot, norm, scale, sub } from '../../src/core/math/vec'
import { addShape, updateShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { analyze, defaultContext } from '../../src/core/sigil/analyze'
import { arcInfo } from '../../src/content/primitives/curves'
import { buildSnapIndex, snapArcBulge } from '../../src/ui/studio/snap'

export const RADII = [.015, .02, .03, .04, .042, .043, .05, .1, .3, .6, .8]
export function targets(doc: SigilDoc, clockwise: boolean) {
  const pent = doc.shapes.find(s => s.prim === 'pent')
  if (!pent) return []
  const vs = R.primitives.must('pent').geom(pent.p).vertices
  return vs.map((c, i) => {
    const p = vs[(i + 2) % 5], q = vs[(i + 3) % 5], a = clockwise ? q : p, b = clockwise ? p : q
    const mid = scale(add(a, b), .5), r = dist(c, a), bulge = add(c, scale(norm(sub(mid, c)), r))
    const normal = norm({ x: a.y - b.y, y: b.x - a.x }), h = dot(sub(bulge, mid), normal)
    return { i, a, b, c, r, h, bulge }
  })
}

export function baseDrawing(radius: number, rotation: number) {
  return addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: radius, rot: rotation }).doc
}
export function addGuides(doc: SigilDoc) {
  for (const target of targets(doc, false)) doc = addShape(doc, 'circle', {
    cx: target.c.x, cy: target.c.y, r: target.r,
  }, { guide: true }).doc
  return doc
}

export function trace(doc: SigilDoc, clockwise: boolean) {
  const steps = targets(doc, clockwise)
  return doc.shapes.filter(s => s.prim === 'arc').map(s => {
    const info = arcInfo(s.p), target = steps.find(t => dist(info.a, t.a) + dist(info.b, t.b) < 1e-6)
    return { id: s.id, p: s.p, bulge: info.bulge, center: info.c, target: target?.i,
      expectedH: target?.h, centerError: target ? dist(info.c, target.c) : null,
      bulgeError: target ? dist(info.bulge, target.bulge) : null }
  })
}

/** Uses the same snap and drag APIs as StudioCanvas; complements actual pointer drawing. */
export function matrix() {
  const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .02 })
  return RADII.flatMap(radius => [Math.PI / 2, .23].flatMap(rotation => [true, false].map(clockwise => {
    let doc = addGuides(baseDrawing(radius, rotation))
    let snapError = 0
    for (const target of targets(doc, clockwise)) {
      const def = R.primitives.must('arc'), p = def.create(target.a, target.b, { defaultSize: .5 })
      const added = addShape(doc, 'arc', p); doc = added.doc
      const hit = snapArcBulge(target.bulge, buildSnapIndex(doc, new Set([added.id])), {
        radius: .01, angles: [],
      }, target.a, target.b)
      snapError = Math.max(snapError, dist(hit.p, target.bulge))
      doc = updateShape(doc, added.id, def.drag(p, 'bulge', hit.p, { p, at: arcInfo(p).bulge }))
    }
    const a = analyze(doc, ctx), arcs = trace(doc, clockwise)
    return { radius, rotation, clockwise, precision: ctx.precision, expectedH: arcs[0].expectedH,
      actualH: arcs[0].p.h, snapError, centerError: Math.max(...arcs.map(a => a.centerError ?? Infinity)),
      reversed: arcs.filter(a => a.expectedH !== undefined && a.p.h * a.expectedH < 0).length,
      inactive: a.features.shapes.filter(s => s.prim !== 'circle' && !s.active).map(s => ({ id: s.id, reason: s.reason })),
      width: a.lines.some(l => l.rule === 'st.width') }
  })))
}
