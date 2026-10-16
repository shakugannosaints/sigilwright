import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import graduation from '../src/content/migrations/graduation-v1.json'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { defaultContext } from '../src/core/sigil/analyze'
import { settleEconomy } from '../src/core/sigil/economy'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { analyzeSpatial } from '../src/core/spatial/analyze'
import { spatialDualities } from '../src/core/spatial/duality'
import { addSpatial } from '../src/core/spatial/ops'
import { edgeSolids, solidGeometry } from '../src/core/spatial/solids'
import { emptySpatialDoc, type SpatialCore, type SpatialSigilDoc } from '../src/core/spatial/types'
import { v3 } from '../src/core/spatial/math'

const context = () => defaultContext({ wardTier: 6, capacity: 4096, precision: .00001,
  dimension: { level: 6, capacity: 4096, depth: 3 } })
const analyze = (doc: SpatialSigilDoc) => analyzeSpatial(doc, context(), {
  key: 'non-color-budget', document: () => undefined, planar: () => undefined,
})
const starter = () => addSpatial(emptySpatialDoc(), 'solid', { x: .01, y: .02, z: .03, r: .05 }, { solid: 'tetrahedron' })
function game() {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  g.state.blueprint = { nodes: [], links: [] }
  for (const r of R.research.all()) if (r.campaign === 'dimension') g.state.research.push(r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate(); return g
}
function productive(doc: SpatialSigilDoc) {
  const a = analyze(doc)
  expect(a.spatial!.complete).toBe(true)
  expect(a.spatial!.issues.some(i => i.key === 'budget')).toBe(false)
  expect(a.total).toBeGreaterThan(0)
  expect(settleEconomy(a, context()).economy.total.gt(0)).toBe(true)
  return a
}

describe('non-color spatial budgets count relevant geometric proofs', () => {
  it('keeps a core productive inside many strictly nested spheres', () => {
    let doc = starter()
    for (let i = 0; i < 500; i++) doc = addSpatial(doc, 'sphere', { x: 0, y: 0, z: 0, r: .2 + i * .001 })
    const a = productive(doc)
    expect(a.spatial!.contacts).toHaveLength(0)
    expect(a.output.fire).toBeCloseTo(analyze(starter()).output.fire, 12)
  })
  it('rejects nested and parallel circles before charging their contact proofs', () => {
    let doc = starter()
    for (let i = 0; i < 500; i++) doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .2 + i * .001 })
    expect(productive(doc).spatial!.contacts).toHaveLength(0)
  })
  it('rejects distant sphere-plane pairs and circles that cannot be sphere sections', () => {
    for (const kind of ['plane', 'circle'] as const) {
      let doc = starter()
      for (let i = 0; i < 350; i++) doc = addSpatial(doc, 'sphere', { x: 0, y: 0, z: 0, r: .5 + i * .0001 })
      for (let i = 0; i < 350; i++) doc = addSpatial(doc, kind, kind === 'plane'
        ? { x: 0, y: 0, z: .7 + i * .0001 } : { x: 0, y: 0, z: 0, r: .1 + i * .0001 })
      expect(productive(doc).spatial!.contacts).toHaveLength(0)
    }
  })
  it('counts stored physical path points after merging identical paths', () => {
    let doc = starter()
    for (let i = 0; i < 2047; i++) doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .4 })
    const a = productive(doc)
    expect(a.spatial!.paths).toHaveLength(7)
    expect(a.spatial!.paths.find(p => p.closed)!.ids).toHaveLength(2047)
  })
  it('keeps construction-guide drawing points outside the production proof budget', () => {
    let doc = starter()
    for (let i = 0; i < 2047; i++) doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .2 + i * .0002 }, { guide: true })
    const a = productive(doc)
    expect(a.spatial!.paths.reduce((n, p) => n + p.points.length, 0)).toBeGreaterThan(131072)
    expect(a.spatial!.paths.filter(p => !p.guide)).toHaveLength(6)
    expect(a.output.fire).toBeCloseTo(analyze(starter()).output.fire, 12)
  })
  it('preserves guide planes for binding without enumerating their production contacts', () => {
    let doc = starter()
    for (let i = 0; i < 350; i++) doc = addSpatial(doc, 'sphere', { x: 0, y: 0, z: 0, r: .5 + i * .0001 })
    for (let i = 0; i < 350; i++) doc = addSpatial(doc, 'plane', { x: 0, y: 0, z: i * .0001 }, { guide: true })
    expect(productive(doc).spatial!.contacts).toHaveLength(0)
    doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .5 }, { bind: { construct: 'spherePlane', sources: ['v2', 'v352'] } })
    const a = productive(doc)
    expect(a.spatial!.contacts).toHaveLength(1)
    expect(a.spatial!.contacts[0].ids).toEqual(['v2', 'v702'])
  })
  it('excludes parallel diagonal segments whose broad-phase boxes overlap', () => {
    let doc = starter()
    for (let i = 0; i < 500; i++) doc = addSpatial(doc, 'segment', {
      ax: -.4, ay: -.15 + i * .0003, az: 0, bx: .4, by: .05 + i * .0003, bz: 0,
    })
    expect(productive(doc).spatial!.contacts).toHaveLength(0)
  })
  it('rejects parallel circle planes and skew segments before charging exact contacts', () => {
    let doc = starter()
    for (let i = 0; i < 350; i++) doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .2 + i * .0001 })
    for (let i = 0; i < 350; i++) doc = addSpatial(doc, 'segment', {
      ax: -.4, ay: -.1, az: .05 + i * .0001, bx: .4, by: .1, bz: .05 + i * .0001,
    })
    expect(productive(doc).spatial!.contacts).toHaveLength(0)
    let skew = starter()
    for (let i = 0; i < 500; i++) {
      const angle = i * Math.PI / 500, x = .4 * Math.cos(angle), y = .4 * Math.sin(angle), z = i * .0002
      skew = addSpatial(skew, 'segment', { ax: -x, ay: -y, az: z - .04, bx: x, by: y, bz: z + .04 })
    }
    expect(productive(skew).spatial!.contacts.length).toBeLessThan(1000)
  })
  it('does not attempt regular cages from leaves of a large open edge star', () => {
    const vertices = [v3()], edges: [number, number][] = []
    let doc = starter()
    for (let i = 0; i < 150; i++) {
      const t = i * .239, r = .1 + i * .001, q = v3(r * Math.cos(t), r * Math.sin(t), .05 * Math.sin(i * .73))
      vertices.push(q); edges.push([0, i + 1])
      doc = addSpatial(doc, 'segment', { ax: 0, ay: 0, az: 0, bx: q.x, by: q.y, bz: q.z })
    }
    const result = edgeSolids(vertices, edges)
    expect(result.complete).toBe(true)
    expect(result.solids).toHaveLength(0)
    expect(productive(doc).spatial!.cores).toHaveLength(1)
  })
  it('does not spend face-witness budget on empty duality index cells', () => {
    const g = solidGeometry('tetrahedron'), cores: SpatialCore[] = Array.from({ length: 1300 }, (_, i) => ({
      id: 'c' + i, objectIds: ['o' + i], solid: 'tetrahedron', center: v3(i * .0001, 0, 0), radius: .02,
      vertices: g.vertices.map(v => v3(v.x * .02 + i * .0001, v.y * .02, v.z * .02)), element: 'fire', value: 1,
    }))
    const result = spatialDualities(cores, 100000)
    expect(result.complete).toBe(true)
    expect(result.pairs).toHaveLength(0)
  })
  it('completes a regular 8 by 8 by 8 array with its exact 24-fold spatial symmetry', () => {
    let doc = emptySpatialDoc()
    for (let i = 0; i < 512; i++) doc = addSpatial(doc, 'solid', {
      x: (i % 8 - 3.5) * .1, y: (Math.floor(i / 8) % 8 - 3.5) * .1, z: (Math.floor(i / 64) - 3.5) * .1, r: .01,
    }, { solid: 'cube' })
    const a = productive(doc)
    expect(a.spatial!.cores).toHaveLength(512)
    expect(a.spatial!.symmetry).toBe(24)
    expect(a.output.earth).toBeCloseTo(512 * 3 * .08 * .01 ** 3 * (1 + .1 * Math.log2(24)), 12)
  })
  it('indexes circle symmetry by center and radius before exact orientation checks', () => {
    let doc = addSpatial(emptySpatialDoc(), 'solid', { x: 0, y: 0, z: 0, r: .05 }, { solid: 'tetrahedron' })
    for (let i = 0; i < 1100; i++) doc = addSpatial(doc, 'circle', { x: 0, y: 0, z: 0, r: .1 + i * .0006 })
    expect(productive(doc).spatial!.symmetry).toBe(4)
  })
  it('does not enumerate a ternary reaction without independently owned source elements', () => {
    let doc = starter()
    for (let i = 0; i < 90; i++) doc = addSpatial(doc, 'sphere', {
      x: .01 * Math.sin(i * .513), y: .01 * Math.cos(i * .357), z: .01 * Math.sin(i * .733), r: .5,
    })
    const a = productive(doc)
    expect(a.spatial!.contacts).toHaveLength(90 * 89 / 2)
    expect(a.spatial!.fusions).toHaveLength(0)
    expect(a.output.fire).toBeCloseTo(analyze(starter()).output.fire, 12)
  })
  it('still rejects genuinely excessive transverse contacts without partial output', () => {
    let doc = starter()
    for (let i = 0; i < 450; i++) {
      const angle = i * Math.PI / 450, x = .4 * Math.cos(angle), y = .4 * Math.sin(angle)
      doc = addSpatial(doc, 'segment', { ax: -x, ay: -y, az: 0, bx: x, by: y, bz: 0 })
    }
    const a = analyze(doc)
    expect(a.spatial!.complete).toBe(false)
    expect(a.spatial!.issues).toContainEqual(expect.objectContaining({ key: 'budget' }))
    expect(a.total).toBe(0)
    expect(settleEconomy(a, context()).economy.total.eq(0)).toBe(true)
  })
  it('retains the exact cage proof limit', () => {
    const g = solidGeometry('cube')
    expect(edgeSolids(g.vertices, g.edges, 0).complete).toBe(false)
    expect(edgeSolids(g.vertices, g.edges).solids).toHaveLength(1)
  })
  it('counts the physical union of repeated boundaries inside a nested planar projection', () => {
    const g = game()
    let leaf = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .1, rot: 0 }).doc
    for (let i = 1; i <= 128; i++) leaf = addShape(leaf, 'circle', { cx: 0, cy: 0, r: i * .001 }).doc
    const leafId = g.createDesign('Repeated boundaries', leaf)
    let parent = emptyDoc()
    for (let i = 1; i <= 32; i++) parent = addShape(parent, 'sub', {
      cx: 0, cy: 0, r: i / 64, rot: 0, did: Number(leafId.slice(1)),
    }).doc
    const parentId = g.createDesign('Nested projection', parent), doc = addSpatial(emptySpatialDoc(), 'planar', {
      x: 0, y: 0, z: 0, scale: .5, did: Number(parentId.slice(1)),
    }), a = g.analyzeDoc(doc), e = g.economicForDoc(doc)!
    expect(g.ctx().paint).toBeUndefined()
    expect(a.spatial!.complete).toBe(true)
    expect(a.spatial!.paths.reduce((n, p) => n + p.points.length, 0)).toBeLessThan(131072)
    const expected = g.economicForDesign(parentId)!.total.mul(.5 ** 2 * a.eta)
    expect(e.total.gt(0)).toBe(true)
    expect(e.total.div(expected).toNumber()).toBeCloseTo(1, 12)
  })
  it('delivers the restored geometry through saved designs, blueprint flow and shared world settlement', () => {
    const original = game()
    let doc = starter()
    for (let i = 0; i < 500; i++) doc = addSpatial(doc, 'sphere', { x: 0, y: 0, z: 0, r: .2 + i * .001 })
    const id = original.createDesign('Nested sphere producer', doc), node = original.addNode('sigil', 0, 0, id)!
    const g = new Game(deserialize(serialize(original.state)))
    expect(g.ctx().paint).toBeUndefined()
    expect(g.analyzeDoc(g.state.designs[id].doc).spatial!.complete).toBe(true)
    expect(g.economicForDesign(id)!.total.gt(0)).toBe(true)
    expect(new Decimal(g.flow.produce.fire).gt(0)).toBe(true)
    expect(g.deployWorldNode(node, { x: 0, y: 0, z: 0, scale: 1 })).toBeUndefined()
    const world = g.worldAnalysis()!
    expect(world.complete).toBe(true)
    expect(world.members.get(node)!.economy!.total.gt(0)).toBe(true)
    expect(new Decimal(g.flow.produce.fire).gt(0)).toBe(true)
  })
})
