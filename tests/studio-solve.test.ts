import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game, completeDesignSolve, designDependenciesReady } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'
import { LibrarySummaries } from '../src/ui/blueprint/librarySummaries'

const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const ring = () => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
const node = (g: Game, id: string) => g.state.blueprint.nodes.find(n => n.id === id)!
const finish = (g: Game, id: string) => {
  const doc = g.state.designs[id].doc, version = g.designsKey(), context = g.geometryContextKey()
  return completeDesignSolve(g, id, doc, g.analyzeDoc(doc, id), context, version)
}

describe('manual drawing solve gate', () => {
  it('stages and wires an unsolved drawing at capacity without analysis, slots or output', () => {
    const g = new Game(), live = g.createDesign('live', triangle())
    g.addNode('sigil', 0, 0, live)
    const id = g.createDesign('paused', triangle(), undefined, true)
    const analyze = vi.spyOn(g, 'analyzeDoc')
    const staged = g.addNode('sigil', 0, 0, id)!
    expect(staged).toBeTruthy()
    expect(g.slotsUsed()).toBe(1)
    expect(g.analysisFor(id)).toBeUndefined()
    expect(g.productionShape(id)).toBeUndefined()
    expect(new LibrarySummaries().pending(g).map(r => r.id)).not.toContain(id)
    expect(g.setGeneratorEnabled(staged, true)).toBe(false)
    const wire = g.connect(staged, 'fire', 'n1', 'in')!
    expect(wire).toBeTruthy()
    g.pruneLinks()
    expect(g.state.blueprint.links.some(l => l.id === wire)).toBe(true)
    expect(g.flow.nodes.get(staged)?.active).toBe(false)
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(analyze).not.toHaveBeenCalled()
  })

  it('keeps each card off after solving, including amplifier cards', () => {
    for (const doc of [triangle(), ring()]) {
      const g = new Game(), id = g.createDesign('paused', doc, undefined, true)
      g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 2; g.invalidate()
      const a = g.addNode('sigil', 0, 0, id)!, b = g.addNode('sigil', 0, 0, id)!
      expect(finish(g, id)).toBe(true)
      expect(g.designReady(id)).toBe(true)
      expect(g.generatorEnabled(node(g, a))).toBe(false)
      expect(g.generatorEnabled(node(g, b))).toBe(false)
      expect(g.slotsUsed()).toBe(0)
      expect(g.setGeneratorEnabled(a, true)).toBe(true)
      expect(g.slotsUsed()).toBe(1)
      expect(g.generatorEnabled(node(g, b))).toBe(false)
    }
  })

  it('holds existing cards and their wires when a published drawing is saved without solving', () => {
    const g = new Game(), id = g.createDesign('live', triangle()), a = g.addNode('sigil', 0, 0, id)!
    const wire = g.connect(a, 'fire', 'n1', 'in')!
    expect(g.rate('mana').gt(0)).toBe(true)
    g.saveDesign(id, triangle(), undefined, true)
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(g.slotsUsed()).toBe(0)
    expect(g.state.blueprint.links.some(l => l.id === wire)).toBe(true)
    expect(finish(g, id)).toBe(true)
    expect(g.generatorEnabled(node(g, a))).toBe(true)
    expect(g.state.blueprint.links.some(l => l.id === wire)).toBe(true)
    expect(g.rate('mana').gt(0)).toBe(true)
  })

  it('blocks dependent designs without expanding their geometry and permits finite self recursion', () => {
    const g = new Game(), child = g.createDesign('child', triangle())
    const parent = g.createDesign('parent', addShape(triangle(), 'sub', { cx: 0, cy: 0, r: .5, did: Number(child.slice(1)), rot: 0 }).doc)
    const a = g.addNode('sigil', 0, 0, parent)!
    g.saveDesign(child, triangle(), undefined, true)
    expect(g.designReady(parent)).toBe(false)
    expect(designDependenciesReady(g, g.state.designs[parent].doc, parent)).toBe(false)
    expect(g.productionShape(parent)).toBeUndefined()
    expect(g.generatorEnabled(node(g, a))).toBe(false)
    expect(finish(g, child)).toBe(true)
    expect(g.designReady(parent)).toBe(true)
    expect(g.generatorEnabled(node(g, a))).toBe(false)
    const self = g.createDesign('self', triangle(), undefined, true)
    g.saveDesign(self, addShape(triangle(), 'sub', { cx: 0, cy: 0, r: .4, did: Number(self.slice(1)), rot: 0 }).doc, undefined, true)
    expect(designDependenciesReady(g, g.state.designs[self].doc, self)).toBe(true)
    expect(finish(g, self)).toBe(true)
  })

  it('rejects stale document, context and dependency-version completions', () => {
    const g = new Game(), id = g.createDesign('paused', triangle(), undefined, true)
    const doc = g.state.designs[id].doc, context = g.geometryContextKey(), version = g.designsKey(), analysis = g.analyzeDoc(doc, id)
    expect(completeDesignSolve(g, id, ring(), analysis, context, version)).toBe(false)
    g.state.upgrades['u.capacity'] = 1; g.invalidate()
    expect(completeDesignSolve(g, id, doc, analysis, context, version)).toBe(false)
    const next = g.geometryContextKey()
    g.createDesign('unrelated', triangle())
    expect(completeDesignSolve(g, id, doc, analysis, next, version)).toBe(false)
    expect(g.state.designs[id].unresolved).toBe(true)
  })

  it('permits explicit solves across a reference cycle while holding production until every body is solved', () => {
    const g = new Game(), a = g.createDesign('a', triangle(), undefined, true), b = g.createDesign('b', triangle(), undefined, true)
    const sub = (id: string) => addShape(triangle(), 'sub', { cx: 0, cy: 0, r: .4, did: Number(id.slice(1)), rot: 0 }).doc
    g.saveDesign(a, sub(b), undefined, true); g.saveDesign(b, sub(a), undefined, true)
    expect(finish(g, a)).toBe(true)
    expect(g.designReady(a)).toBe(false)
    expect(g.productionShape(a)).toBeUndefined()
    expect(finish(g, b)).toBe(true)
    expect(g.designReady(a)).toBe(true)
    expect(g.designReady(b)).toBe(true)
  })

  it('persists paused drafts and inert cards through reload and offline simulation', () => {
    const g = new Game(), id = g.createDesign('paused', triangle(), undefined, true)
    const a = g.addNode('sigil', 0, 0, id)!
    g.connect(a, 'fire', 'n1', 'in')
    g.state.studioDraft = { name: 'paused', designId: id, doc: triangle(), solveEnabled: false }
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.studioDraft?.solveEnabled).toBe(false)
    expect(restored.state.designs[id].unresolved).toBe(true)
    restored.simulate(120)
    expect(restored.state.res.mana.eq(0)).toBe(true)
    expect(restored.slotsUsed()).toBe(0)
    expect(restored.bestDesignP()).toBe(0)
    expect(new LibrarySummaries().pending(restored)).toEqual([])
  })

  it('adopts worker production scalars instead of repeating the solve on the input thread', () => {
    const g = new Game(), id = g.createDesign('paused', triangle(), undefined, true)
    const doc = g.state.designs[id].doc, a = g.analyzeDoc(doc, id)
    const shape = { kind: a.kind, output: a.output, geometricFour: a.geometricFour, m: a.m, T: a.T, quality: a.total }
    expect(completeDesignSolve(g, id, doc, a, g.geometryContextKey(), g.designsKey(), shape)).toBe(true)
    const geometric = vi.spyOn(g as never as { geometryAnalysis: () => unknown }, 'geometryAnalysis')
    expect(g.productionShape(id)).toBe(shape)
    expect(geometric).not.toHaveBeenCalled()
  })
})
