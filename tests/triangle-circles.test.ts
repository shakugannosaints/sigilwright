import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import '../src/content/sigil'
import { R } from '../src/core/registry'
import { addShape, applyConstruct, updateShape } from '../src/core/sigil/ops'
import { emptyDoc, type Params } from '../src/core/sigil/types'
import { itriVertices } from '../src/content/primitives/itri'
import { closestOnSegment, dist } from '../src/core/math/vec'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { FadedPath } from '../src/ui/sigil/render'

const triangles: Params[] = [
  { ax: 0, ay: 0.6, rot: -Math.PI / 2, h: 1, w: 0.5 },
  { ax: 0.2, ay: -0.3, rot: 0, h: 0.6, w: 0.25 },
  { ax: -0.1, ay: 0.1, rot: 0.37, h: 0.4, w: 0.8 },
  { ax: 0, ay: 0, rot: Math.PI, h: 2, w: 0.01 },
  { ax: 0, ay: 0, rot: Math.PI / 2, h: 0.01, w: 2 },
]

describe.each(['incircle', 'circumcircle'])('isosceles triangle %s', construct => {
  it.each(triangles)('creates a geometrically correct, renderable hover preview: %j', p => {
    const source = addShape(emptyDoc(), 'itri', p)
    expect(R.constructs.must(construct).accepts(source.doc.shapes[0], 'polygon')).toBe(true)
    const result = applyConstruct(source.doc, source.id, construct)
    const circle = result.doc.shapes[1]
    expect(Object.values(circle.p).every(Number.isFinite)).toBe(true)
    expect(circle.p.r).toBeGreaterThan(0)
    const center = { x: circle.p.cx, y: circle.p.cy }
    const vertices = itriVertices(p)
    for (const [i, vertex] of vertices.entries()) {
      const radius = construct === 'incircle'
        ? dist(center, closestOnSegment(center, vertex, vertices[(i + 1) % 3]).point)
        : dist(center, vertex)
      expect(radius).toBeCloseTo(circle.p.r, 9)
    }
    const curves = R.primitives.must('circle').geom(circle.p).curves
    const svg = renderToStaticMarkup(createElement(FadedPath, { curves }))
    expect(svg).not.toMatch(/NaN|undefined|Infinity/)
    expect(source.doc.shapes).toHaveLength(1)
  })

  it('follows edits of the source and remains recognized by analysis', () => {
    const source = addShape(emptyDoc(), 'itri', triangles[0])
    const made = applyConstruct(source.doc, source.id, construct)
    const p = { ...triangles[1], h: 0.5, w: 0.3 }
    const updated = updateShape(made.doc, source.id, p)
    const fresh = applyConstruct(addShape(emptyDoc(), 'itri', p).doc, source.id, construct)
    expect(updated.shapes[1].p).toEqual(fresh.doc.shapes[1].p)
    const analysis = analyze(updated, defaultContext({ wardTier: 6 }))
    expect(analysis.lines.some(l => l.rule === (construct === 'incircle' ? 'st.incircle' : 'st.circum'))).toBe(true)
  })

  it('maps circle movement and resizing back to the triangle without changing its proportions', () => {
    const source = addShape(emptyDoc(), 'itri', triangles[1])
    const made = applyConstruct(source.doc, source.id, construct)
    const before = made.doc.shapes[1].p
    const target = { cx: before.cx + 0.1, cy: before.cy - 0.2, r: before.r * 1.5 }
    const updated = updateShape(made.doc, made.ids[0], target)
    const triangle = updated.shapes[0].p
    expect(triangle.h).toBeCloseTo(triangles[1].h * 1.5, 10)
    expect(triangle.w).toBeCloseTo(triangles[1].w * 1.5, 10)
    expect(triangle.rot).toBe(triangles[1].rot)
    expect(triangle).not.toHaveProperty('cx')
    expect(triangle).not.toHaveProperty('R')
    for (const key of ['cx', 'cy', 'r']) expect(updated.shapes[1].p[key]).toBeCloseTo(target[key as keyof typeof target], 10)
    expect(updated.shapes[1].bind).toEqual(made.doc.shapes[1].bind)
    const repeated = updateShape(updated, made.ids[0], target)
    for (const key of ['ax', 'ay', 'h', 'w']) expect(repeated.shapes[0].p[key]).toBeCloseTo(triangle[key], 10)
  })
})
