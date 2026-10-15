import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import graduation from '../src/content/migrations/graduation-v1.json'
import { deserialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc, type SolidKind } from '../src/core/spatial/types'
import { SOLID_ELEMENTS, solidGeometry } from '../src/core/spatial/solids'
import { scale3 } from '../src/core/spatial/math'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { SPATIAL_SOLID_GROWTH } from '../src/content/economy/dimension'

function game(stage = 'solids') {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  const studies = ['entry', 'spheres', 'binaryGeometry', 'planeOffset', 'planeConstruct', 'planeFree', 'binary', 'solids', 'octahedron', 'icosahedron', 'dodecahedron', ...(stage === 'solids' ? [] : ['ternary']), ...(stage === 'compound' ? ['compound'] : [])]
  for (const key of studies) {
    const r = R.research.must('r.dimension.' + key); g.state.research.push(r.id)
    for (const id of r.unlocks.rules ?? []) g.state.rules[id] = 'mastered'
  }
  g.invalidate(); return g
}
function source(solid: SolidKind, r = .18) {
  return addSpatial(addSpatial(emptySpatialDoc(), 'sphere', { x: 0, y: 0, z: 0, r }), 'solid', { x: 0, y: 0, z: 0, r }, { solid })
}
describe('post-graduation economic growth follows actual native sources', () => {
  it.each(['tetrahedron', 'cube', 'octahedron', 'icosahedron', 'dodecahedron'] as const)('grows %s at each main research without changing its geometric quality', solid => {
    const g = game(), doc = source(solid), e = SOLID_ELEMENTS[solid]
    const geometry = g.analyzeDoc(doc), first = g.economicForDoc(doc)!.output[e]
    expect(first.gt(0)).toBe(true)
    expect(g.stats.get('tune.space.solid.mul')).toBe(SPATIAL_SOLID_GROWTH.solids)
    for (const key of ['ternary', 'compound']) {
      const before = g.economicForDoc(doc)!.output[e]
      g.state.research.push('r.dimension.' + key); g.invalidate()
      expect(g.economicForDoc(doc)!.output[e].div(before).toNumber()).toBeCloseTo(SPATIAL_SOLID_GROWTH[key])
      expect(g.analyzeDoc(doc).geometricFour).toBe(geometry.geometricFour)
    }
  })
  it('uses the same economic growth for hand-built and preset solids', () => {
    const g = game('compound'), doc = source('cube'), solid = solidGeometry('cube')
    let manual = addSpatial(emptySpatialDoc(), 'sphere', { x: 0, y: 0, z: 0, r: .18 })
    for (const [x, y] of solid.edges) {
      const a = scale3(solid.vertices[x], .18), b = scale3(solid.vertices[y], .18)
      manual = addSpatial(manual, 'segment', { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z })
    }
    expect(g.economicForDoc(manual)!.output.earth.div(g.economicForDoc(doc)!.output.earth).toNumber(), JSON.stringify(g.analyzeDoc(manual).spatial)).toBeCloseTo(1, 10)
  })
  it('applies growth once to finite spatial references, agreeing with expanded geometry', () => {
    const g = game('compound'), leaf = g.createDesign('Native leaf', source('tetrahedron'))
    const nested = g.createDesign('Finite body', addSpatial(emptySpatialDoc(), 'reference', { x: 0, y: 0, z: 0, scale: .8, did: Number(leaf.slice(1)) }))
    const parent = addSpatial(emptySpatialDoc(), 'reference', { x: 0, y: 0, z: 0, scale: .7, did: Number(nested.slice(1)) })
    const plain = source('tetrahedron', .18 * .8 * .7)
    expect(g.economicForDoc(parent)!.output.fire.div(g.economicForDoc(plain)!.output.fire).toNumber()).toBeCloseTo(1, 10)
  })
  it('leaves ordinary and imported planar sources on their existing scale', () => {
    const g = game(), doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .2, rot: 0 }).doc
    const id = g.createDesign('Ordinary leaf', doc), planar = addSpatial(emptySpatialDoc(), 'planar', { x: 0, y: 0, z: 0, scale: .5, did: Number(id.slice(1)) })
    const ordinary = g.economicForDoc(doc)!.output.fire, imported = g.economicForDoc(planar)!.output.fire
    for (const key of ['ternary', 'compound']) { g.state.research.push('r.dimension.' + key); g.invalidate() }
    expect(g.economicForDoc(doc)!.output.fire.eq(ordinary)).toBe(true)
    expect(g.economicForDoc(planar)!.output.fire.eq(imported)).toBe(true)
    expect(imported.gt(0)).toBe(true)
  })
})
