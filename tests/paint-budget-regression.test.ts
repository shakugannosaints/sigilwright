import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import graduation from '../src/content/migrations/graduation-v1.json'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { localPaintGeometry } from '../src/core/paint/geometry'
import { paintScene } from '../src/core/paint/scene'
import { appendPaintLines, type PaintBand, type PaintLine, type PaintResult } from '../src/core/paint/types'
import { settleEconomy } from '../src/core/sigil/economy'
import * as paintTypes from '../src/core/paint/types'
import { editPaint } from '../src/core/paint/edit'

const fire: PaintBand[] = [{ from: 0, to: 1, color: 'fire', strength: 1 }]
function game() {
  const g = new Game(deserialize(JSON.stringify(graduation.state)))
  g.state.blueprint = { nodes: [], links: [] }
  for (const r of R.research.all()) if (r.campaign === 'dimension' || r.id.startsWith('r.coating.')) g.state.research.push(r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate(); return g
}
function withoutCoating(g: Game) {
  const plain = new Game(deserialize(serialize(g.state)))
  plain.state.research = plain.state.research.filter(id => !id.startsWith('r.coating.'))
  plain.invalidate(); return plain
}
function dense() {
  let doc = emptyDoc()
  for (let i = 0; i < 24; i++) doc = addShape(doc, 'tri', {
    cx: 0, cy: 0, R: .4 + Math.floor(i / 6) * .08, rot: i * Math.PI / 18,
  }).doc
  return addShape(doc, 'circle', { cx: 0, cy: 0, r: .95 }).doc
}
function spatialDense(g: Game) {
  const leaf = g.createDesign('Dense planar', dense())
  let doc = addSpatial(emptySpatialDoc(), 'planar', { x: 0, y: 0, z: 0, scale: .2, did: Number(leaf.slice(1)) })
  for (const r of [.6, .8]) doc = addSpatial(doc, 'sphere', { x: 0, y: 0, z: 0, r })
  return doc
}
describe('coating completion depends on actual economic work', () => {
  it('keeps an unpainted spatial module productive inside concentric spheres', () => {
    const g = game(), doc = spatialDense(g), a = g.analyzeDoc(doc)
    expect(a.spatial!.complete).toBe(true)
    expect(a.spatial!.cores.length).toBeGreaterThan(230)
    const plain = withoutCoating(g).economicForDoc(doc)!, result = g.economicForDoc(doc)!
    expect(plain.total.gt(0)).toBe(true)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(plain.total).toNumber()).toBeCloseTo(1)
  })
  it('uses the same completed spatial coloring in a world member', () => {
    const g = game(), id = g.createDesign('World producer', spatialDense(g)), node = g.addNode('sigil', 0, 0, id)!
    expect(g.deployWorldNode(node, { x: 0, y: 0, z: 0, scale: 1 })).toBeUndefined()
    const world = g.worldAnalysis()!
    expect(world.analysis.spatial!.complete).toBe(true)
    expect(world.complete).toBe(true)
    expect(world.members.get(node)!.economy!.total.gt(0)).toBe(true)
  })
  it('does not turn missing carrier colors into a large planar symmetry search', () => {
    const g = game(); let doc = dense()
    for (const [cx, cy] of [[-.04, 0], [.04, 0], [0, .04]]) {
      doc = addShape(doc, 'circle', { cx, cy, r: .9 }).doc
      doc.shapes.at(-1)!.paint = [{ from: 0, to: 1, color: 'aether', strength: 1 }]
    }
    expect(g.analyzeDoc(doc).cores.some(c => c.core.element === 'aether')).toBe(false)
    const plain = withoutCoating(g).economicForDoc(doc)!, result = g.economicForDoc(doc)!
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(plain.total).toNumber()).toBeCloseTo(1)
  })
  it('keeps computed nested income when only its diagnostic list is large', () => {
    const g = game(), leaf = dense(); leaf.shapes[0].paint = fire
    const child = g.createDesign('Painted sources', leaf); let root = emptyDoc()
    for (let i = 0; i < 70; i++) root = addShape(root, 'sub', {
      cx: (i % 9 - 4) * .16, cy: (Math.floor(i / 9) - 3.5) * .16, r: .04, rot: 0, did: Number(child.slice(1)),
    }).doc
    const id = g.createDesign('Many placements', root), plain = withoutCoating(g).economicForDesign(id)!, result = g.economicForDesign(id)!
    expect(plain.total.gt(0)).toBe(true)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.gte(plain.total)).toBe(true)
    expect(result.paint!.lines.length).toBeLessThanOrEqual(16384)
    expect(result.paint!.linesTruncated).toBe(true)
    // Compare the same canonical snapshot with every diagnostic retained. Only
    // presentation is replaced in this oracle; the real economic pass is shared.
    const snapshot = serialize(g.state), capped = new Game(deserialize(snapshot)).economicForDesign(id)!
    const append = vi.spyOn(paintTypes, 'appendPaintLines').mockImplementation((target, lines) => { target.lines.push(...lines) })
    const full = (() => {
      try { return new Game(deserialize(snapshot)).economicForDesign(id)! } finally { append.mockRestore() }
    })()
    expect(full.paint!.lines.length).toBeGreaterThan(16384)
    expect(capped.total.eq(full.total)).toBe(true)
    for (const [element, amount] of Object.entries(full.output)) expect(capped.output[element as keyof typeof capped.output].eq(amount)).toBe(true)
  })
  it('merges disjoint physical color intervals without scanning every inactive stroke', () => {
    const g = game(); let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    for (let i = 0; i < 320; i++) {
      doc = addShape(doc, 'segment', { x1: -.8, y1: -.8, x2: .8, y2: -.8 }, { guide: true }).doc
      doc.shapes.at(-1)!.paint = [{ from: i / 320, to: (i + 1) / 320, color: 'fire', strength: 1 }]
    }
    const geometry = localPaintGeometry(doc), result = g.economicForDoc(doc)!
    expect(geometry.complete).toBe(true)
    expect(geometry.line).toBeCloseTo(1.6)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.gt(0)).toBe(true)
  })
  it.each([false, true])('prunes unpainted reference branches with an unrelated painted guide: %s', paintedGuide => {
    const g = game(), triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    let id = g.createDesign('Leaf', triangle())
    for (let level = 0; level < 3; level++) {
      let doc: SigilDoc = triangle()
      for (let i = 0; i < 20; i++) doc = addShape(doc, 'sub', { cx: 0, cy: 0, r: .3, rot: 0, did: Number(id.slice(1)) }).doc
      id = g.createDesign('Shared branch ' + level, doc)
    }
    let root = addSpatial(emptySpatialDoc(), 'planar', { x: 0, y: 0, z: 0, scale: .2, did: Number(id.slice(1)) })
    if (paintedGuide) {
      root = addSpatial(root, 'segment', { ax: -.1, ay: -.8, az: 0, bx: .1, by: -.8, bz: 0 }, { guide: true })
      root.spatial.objects.at(-1)!.paint = fire
    }
    const a = g.analyzeDoc(root), scene = paintScene(root, g.ctx().paint!, did => g.state.designs['d' + did]?.doc, g.economicSubDepth())
    expect(a.spatial!.complete).toBe(true)
    expect(scene.complete).toBe(true)
    const plain = withoutCoating(g).economicForDoc(root)!, result = g.economicForDoc(root)!
    expect(plain.total.gt(0)).toBe(true)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(plain.total).toNumber()).toBeCloseTo(1)
  })
  it('keeps parent guide paint outside an unpainted child layer', () => {
    const g = game(), leaf = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    const id = g.createDesign('Unpainted child', leaf)
    let root = addSpatial(emptySpatialDoc(), 'planar', { x: 0, y: 0, z: 0, scale: 1, did: Number(id.slice(1)) })
    const edge = g.analyzeDoc(leaf).cores[0].core.edges[0]
    root = addSpatial(root, 'segment', { ax: edge[0].x, ay: edge[0].y, az: 0, bx: edge[1].x, by: edge[1].y, bz: 0 }, { guide: true })
    root.spatial.objects.at(-1)!.paint = fire
    const result = g.economicForDoc(root)!, plain = withoutCoating(g).economicForDoc(root)!
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(plain.total).toNumber()).toBeCloseTo(1)
  })
  it('does not turn an unresolved unpainted reference into a completed empty scene', () => {
    const g = game(), root = addSpatial(emptySpatialDoc(), 'planar', { x: 0, y: 0, z: 0, scale: .2, did: 999999 })
    const scene = paintScene(root, g.ctx().paint!, () => undefined), result = g.economicForDoc(root)!
    expect(scene.complete).toBe(false)
    expect(result.paint!.complete).toBe(false)
    expect(result.total.eq(0)).toBe(true)
  })
  it('preserves the strongest late discovery evidence when diagnostics are shortened', () => {
    const g = game(), result: PaintResult = { version: 1, complete: true, used: 1, budget: 48, dilution: 1, lines: [], source: {}, fusion: {} }
    const lines: PaintLine[] = Array.from({ length: 16384 }, () => ({ law: 'core', score: 0, gain: 0, active: true, ids: [] }))
    lines.push({ law: 'domain', score: .9, gain: 0, active: false, ids: ['late'] })
    appendPaintLines(result, lines)
    expect(result.complete).toBe(true)
    expect(result.linesTruncated).toBe(true)
    expect(result.lines.length).toBeLessThanOrEqual(16384)
    expect(result.lines.some(l => l.ids.includes('late') && l.score === .9)).toBe(true)
    g.state.research = g.state.research.filter(id => id !== 'r.coating.law.domain'); g.invalidate()
    g.state.rules['paint.domain'] = 'unknown'
    g.noticePaint(result)
    expect(g.state.rules['paint.domain']).toBe('aware')
    expect(g.researchDiscovered('r.coating.law.domain')).toBe(false)
  })
  it('retains valid spatial sphere coloring and skips zero-income comparisons', () => {
    const g = game(); let root = emptySpatialDoc()
    for (const x of [-.25, .25]) {
      root = addSpatial(root, 'sphere', { x, y: 0, z: 0, r: .2 })
      root = addSpatial(root, 'solid', { x, y: 0, z: 0, r: .025 }, { solid: 'tetrahedron' })
    }
    const colored = { ...root, spatial: { ...root.spatial, objects: root.spatial.objects.map(o => o.kind === 'sphere' ? { ...o, paint: fire } : o) } }
    const base = g.economicForDoc(root)!, result = g.economicForDoc(colored)!, a = g.analyzeDoc(colored)
    expect(result.paint!.complete).toBe(true)
    expect(result.total.div(base.total).toNumber()).toBeCloseTo(1.05)
    const zeroIncome = settleEconomy(a, { ...g.ctx(), elementIncome: { fire: '0' } }, undefined, true, undefined, colored).economy
    expect(zeroIncome.paint!.complete).toBe(true)
    expect(zeroIncome.total.isFinite()).toBe(true)
    expect(zeroIncome.paint!.lines.every(l => Number.isFinite(l.score))).toBe(true)
  })
  it('keeps an existing productive work intact when a bulk paint edit exceeds its transaction budget', () => {
    const g = game(); let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc
    for (let i = 0; i < 350; i++) doc = addShape(doc, 'segment', { x1: -.8, y1: -.7 + i / 250, x2: .8, y2: -.7 + i / 250 }, { guide: true }).doc
    const before = JSON.stringify(doc), rate = g.economicForDoc(doc)!.total
    expect(() => editPaint(doc, doc.shapes.map(s => s.id), g.ctx().paint, { color: 'fire' })).toThrow('paint.budget')
    expect(JSON.stringify(doc)).toBe(before)
    expect(g.economicForDoc(doc)!.total.eq(rate)).toBe(true)
    expect(rate.gt(0)).toBe(true)
  })
})
