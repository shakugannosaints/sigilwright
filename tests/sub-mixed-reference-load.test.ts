import { describe, expect, it } from 'vitest'
import '../src/content'
import { defaultContext } from '../src/core/sigil/analyze'
import { EconomicSigils } from '../src/core/sigil/economy'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'

const ctx = defaultContext({ capacity: 1000, precision: .001, wardTier: 6,
  ruleState: id => ['core.tri', 'core.sub'].includes(id) ? 'mastered' : 'unknown',
  tune: (key, fallback) => key === 'load.point' ? 0 : fallback })
const transfer = { reference: 100, power: 1, coupling: 'source' as const }
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const sub = (doc: SigilDoc, did: number, r: number, cx = 0) => addShape(doc, 'sub', { did, r, cx, cy: 0, rot: 0 }).doc

describe('self and external reference load', () => {
  for (const externalCycle of [false, true]) {
    it(`refreshes self load after adding and removing an external reference, externalCycle=${externalCycle}`, () => {
      const selfOnly = sub(triangle(), 1, .4)
      const mixed = sub(selfOnly, 2, .2)
      const external = externalCycle ? sub(triangle(), 1, .3) : triangle()
      const library = (doc: SigilDoc) => ({ d1: { doc }, d2: { doc: external } })
      const engine = new EconomicSigils(library(selfOnly), ctx, 10, true, transfer)
      const original = engine.evaluate('d1')!.analysis.load
      for (const doc of [mixed, selfOnly, mixed]) {
        engine.updateDocuments(library(doc))
        const actual = engine.evaluate('d1')!
        const fresh = new EconomicSigils(library(doc), ctx, 10, true, transfer).evaluate('d1')!
        expect(actual.analysis.load).toBe(fresh.analysis.load)
        expect(actual.economy.total.eq(fresh.economy.total)).toBe(true)
        const root = engine.inspect('d1')!.inspection.nodes[0]
        expect(root.edges.find(e => e.did === 1)?.load).toBeGreaterThan(1)
        if (doc === mixed) {
          expect(root.references).toMatchObject({ total: 2, effective: 2, merged: 0 })
          expect(actual.analysis.load).toBeGreaterThan(original)
        } else expect(actual.analysis.load).toBe(original)
      }
    })
  }
  for (const depth of [1, 3, 10]) for (const reverse of [false, true]) {
    it(`retains both loads at depth ${depth}, reverse=${reverse}`, () => {
      const doc = reverse ? sub(sub(triangle(), 2, .2, .6), 1, .4) : sub(sub(triangle(), 1, .4), 2, .2, .6)
      const engine = new EconomicSigils({ d1: { doc }, d2: { doc: triangle() } }, ctx, depth, true, transfer)
      const detail = engine.inspect('d1')!.inspection
      const root = detail.nodes[0]
      expect(root.references).toMatchObject({ total: 2, effective: 2, merged: 0 })
      const self = root.edges.find(e => e.did === 1)!, external = root.edges.find(e => e.did === 2)!
      expect(self.target).toBeDefined()
      expect(external.target).toBeDefined()
      expect(self.load).toBeCloseTo(1 + .4 ** 2 * detail.nodes[self.target!].load, 12)
      expect(external.load).toBeCloseTo(1 + .2 ** 2 * detail.nodes[external.target!].load, 12)
      expect(root.load).toBeCloseTo(1.2 + self.load + external.load, 3)
      // A finite self-reference must equal an explicitly unrolled chain with the same external sibling at each level.
      const docs = Object.fromEntries(Array.from({ length: depth + 1 }, (_, i) => {
        const layer = sub(sub(triangle(), i + 11, .4), 2, .2, .6)
        return [`d${i + 10}`, { doc: i < depth ? layer : { ...layer, shapes: layer.shapes.map(s => s.prim === 'sub'
          ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r } } : s) } }]
      }))
      const explicit = new EconomicSigils({ ...docs, d2: { doc: triangle() } }, ctx, depth, false, transfer).evaluate('d10')!
      const cyclic = engine.evaluate('d1')!
      expect(cyclic.analysis.load).toBe(explicit.analysis.load)
      expect(cyclic.economy.total.eq(explicit.economy.total)).toBe(true)
    })
  }
})
