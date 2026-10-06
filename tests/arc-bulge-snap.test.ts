import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { arcInfo } from '../src/content/primitives/curves'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, applyConstruct, updateShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { add, dist, dot, norm, scale, sub } from '../src/core/math/vec'
import { buildSnapIndex, snapArcBulge, snapPoint } from '../src/ui/studio/snap'

function playerDrawing(rot = Math.PI / 2) {
  // Dimensions and incorrect sagitta from the player's SWDP1 package.
  let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .19544990581723892, rot }).doc
  const vertices = R.primitives.must('tri').geom(doc.shapes[0].p).vertices
  doc = addShape(doc, 'arc', { x1: vertices[0].x, y1: vertices[0].y,
    x2: vertices[1].x, y2: vertices[1].y, h: -.044185948473438125 }).doc
  const id = doc.shapes[1].id
  doc = applyConstruct(doc, id, 'rotate', { angle: 2 * Math.PI / 3, px: 0, py: 0 }).doc
  doc = applyConstruct(doc, id, 'rotate', { angle: 4 * Math.PI / 3, px: 0, py: 0 }).doc
  for (const c of vertices) doc = addShape(doc, 'circle', { cx: c.x, cy: c.y, r: dist(vertices[0], vertices[1]) }, { guide: true }).doc
  return { doc, id, vertices }
}

describe('arc bulge snapping on guide circles', () => {
  it('reproduces an off-axis circle snap that loses the intended center after projection', () => {
    const { doc, id, vertices } = playerDrawing()
    const shape = doc.shapes.find(s => s.id === id)!, info = arcInfo(shape.p)
    const normal = norm(sub(info.bulge, info.mid)), tangent = norm(sub(info.b, info.a))
    const sag = dist(vertices[0], vertices[1]) * (1 - Math.cos(Math.PI / 6))
    const ideal = add(info.mid, scale(normal, sag))
    const cursor = add(ideal, scale(tangent, .028))
    const old = snapPoint(cursor, buildSnapIndex(doc, new Set([id])), { radius: .004, angles: [] })
    const p = R.primitives.must('arc').drag(shape.p, 'bulge', old.p, { p: shape.p, at: info.bulge })
    expect(dist(arcInfo(p).c, vertices[2])).toBeGreaterThan(.0015)
  })

  it('retains exact circle intersections and restores width through bound copies', () => {
    const ctx = defaultContext({ wardTier: 6, capacity: 200, precision: .005 })
    for (const rot of [Math.PI / 2, .23]) for (const offset of [-.028, 0, .028]) for (const radius of [.004, .02, .08]) {
      const { doc, id, vertices } = playerDrawing(rot)
      expect(analyze(doc, ctx).lines.some(l => l.rule === 'st.width')).toBe(false)
      const shape = doc.shapes.find(s => s.id === id)!, info = arcInfo(shape.p)
      const normal = norm(sub(info.bulge, info.mid)), tangent = norm(sub(info.b, info.a))
      const sag = dist(vertices[0], vertices[1]) * (1 - Math.cos(Math.PI / 6))
      const ideal = add(info.mid, scale(normal, sag)), cursor = add(ideal, scale(tangent, offset))
      const hit = snapArcBulge(cursor, buildSnapIndex(doc, new Set([id])), { radius, angles: [] }, info.a, info.b)
      expect(dist(hit.p, ideal)).toBeLessThan(1e-9)
      const p = R.primitives.must('arc').drag(shape.p, 'bulge', hit.p, { p: shape.p, at: info.bulge })
      expect(dist(arcInfo(p).c, vertices[2])).toBeLessThan(1e-9)
      const fixed = analyze(updateShape(doc, id, p), ctx)
      expect(fixed.lines.some(l => l.rule === 'st.width')).toBe(true)
      expect(fixed.named.some(n => n.id === 'named.reuleaux')).toBe(true)
      expect(Math.abs(dot(sub(hit.p, info.mid), tangent))).toBeLessThan(1e-9)
    }
  })

  it('selects either true circle intersection and ignores off-axis point locks', () => {
    const doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .2 }, { guide: true }).doc
    const idx = buildSnapIndex(doc)
    idx.midpoints.push({ x: .03, y: .195 })
    for (const sign of [-1, 1]) {
      const hit = snapArcBulge({ x: .03, y: sign * .195 }, idx,
        { radius: .02, angles: [], prev: { kind: 'mid', p: { x: .03, y: sign * .195 } } },
        { x: -.1, y: 0 }, { x: .1, y: 0 })
      expect(hit.kind).toBe('intersection')
      expect(dist(hit.p, { x: 0, y: sign * .2 })).toBeLessThan(1e-9)
    }
    const free = snapArcBulge({ x: .03, y: .12 }, idx, { radius: .02, angles: [] },
      { x: -.1, y: 0 }, { x: .1, y: 0 })
    expect(free).toEqual({ kind: 'free', p: { x: 0, y: .12 } })
  })
})
