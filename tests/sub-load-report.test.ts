import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { importDesignPackage } from '../src/core/save/designPackage'
import { EconomicSigils } from '../src/core/sigil/economy'
import { ReferenceGeometry } from '../src/core/sigil/reference-geometry'

it('keeps trillion-scale recursive quality load out of local production settlement', () => {
  const bundle = importDesignPackage(readFileSync(new URL('./fixtures/recursive-overload-code.txt', import.meta.url), 'utf8'))
  const g = new Game(); g.state.ward = 6
  g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
  const docs = Object.fromEntries(bundle.designs.map(d => [`d${d.id}`, { doc: d.doc }]))
  const ctx = { ...g.ctx(), capacity: 355, symCap: 30, precision: .02 }
  expect(bundle.designs[0].doc.shapes.filter(s => s.prim === 'sub')).toHaveLength(20)
  const geometry = new ReferenceGeometry(docs, ctx, 9, true).evaluate('d1')!.analysis
  const engine = new EconomicSigils(docs, ctx, 9, true, g.subTransfer()), detail = engine.inspect('d1')!
  const local = detail.inspection.nodes[0]
  expect(geometry.load).toBeGreaterThan(1e13)
  expect(geometry.eta).toBeLessThan(1e-20)
  expect(local.references).toMatchObject({ total: 20, effective: 19, merged: 1 })
  // Complete coincident segment copies no longer pay a second outline cost.
  expect(local.load).toBeCloseTo(385.04, 2)
  expect(local.eta).toBeCloseTo((355 / local.load) ** 2, 12)
  expect(local.eta).toBeGreaterThan(.7)
  expect(detail.inspection.nodes.every(n => n.load < 1000 && n.eta > .1)).toBe(true)
  expect(detail.economy.total.gt(0)).toBe(true)
  expect(detail.economy.total.eq(engine.evaluate('d1')!.economy.total)).toBe(true)
}, 20000)
