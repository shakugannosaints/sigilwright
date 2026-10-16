import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { EconomicSigils } from '../src/core/sigil/economy'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { independentProduction } from '../tools/audits/manual-economy-model'

const archive = (label: string) => gunzipSync(readFileSync(`docs/reviews/2026-10-05/subarray-strategy-calibration/data/ordinary-adaptive/${label}.txt.gz`)).toString()

describe('staged economic coupling', () => {
  it('opens target-driven ascension with structure coupling before the first unity', () => {
    const g = new Game(); g.state.ward = 3; g.state.research.push('r.sub')
    expect(g.hasGrant('familiar.ascend')).toBe(false)
    g.state.research.push('r.sub.structure'); g.invalidate()
    expect(g.hasGrant('familiar.ascend')).toBe(true)
    expect(g.state.life.unities).toBe(0)
    expect(g.state.familiars['fam.ascend']).not.toBe(true)
  })
  it('charges first-layer child area-load before the earned structure coupling improves delivery', () => {
    // A controlled geometry fixture, not a migrated save or campaign-time claim.
    const raw = JSON.parse(archive('just-sub')); raw.schema = 9; raw.economyVersion = 6
    const g = new Game(deserialize(JSON.stringify(raw)))
    const leaf = g.productionShape('d60')!.economy!.output.aether
    const root = g.productionShape('d61')!.economy!.output.aether
    const detail = g.inspectEconomicDoc(g.state.designs.d61.doc, 'd61')!.inspection.nodes
    expect(leaf.gt(0)).toBe(true); expect(root.gt(0)).toBe(true)
    expect(detail[0].references.effective).toBe(12)
    expect(detail[0].load).toBeGreaterThan(detail[0].capacity)
    expect(detail[0].eta).toBeCloseTo((detail[0].capacity / detail[0].load) ** 2, 12)
    expect(detail.slice(1).every(n => n.eta === 1)).toBe(true)
    const quality = g.analysisFor('d61')!.geometricFour
    g.state.research.push('r.sub.structure'); g.invalidate()
    expect(g.productionShape('d61')!.economy!.output.aether.gt(root)).toBe(true)
    expect(g.analysisFor('d61')!.geometricFour).toBe(quality)
  })

  it('applies the unlocked global field once at the outer body instead of once per nested layer', () => {
    const g = new Game(); g.state.ward = 4
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.state.research.push('r.sub', 'r.ray'); g.state.upgrades['u.capacity'] = 24; g.invalidate()
    const leaf = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: 0 }).doc
    const docs: Record<string, { doc: typeof leaf }> = { d1: { doc: leaf } }
    for (let depth = 1; depth <= 3; depth++) {
      let doc = addShape(emptyDoc(), 'sub', { did: depth, cx: 0, cy: 0, r: .9, rot: 0 }).doc
      for (let i = 0; i < 6; i++) doc = addShape(doc, 'ray', { x: 0, y: 0, a: i * Math.PI / 3 }).doc
      docs[`d${depth + 1}`] = { doc }
    }
    const plain = new EconomicSigils(docs, g.ctx(), 3, false, { reference: 100, power: 1, coupling: 'structure' }).evaluate('d4')!
    const field = new EconomicSigils(docs, g.ctx(), 3, false, { reference: 100, power: 1, coupling: 'field' }).evaluate('d4')!
    const legacy = new EconomicSigils(docs, g.ctx(), 3, false, { reference: 100, power: 1, coupling: 'legacy' }).evaluate('d4')!
    expect(field.analysis.factors!.global).toBeGreaterThan(1)
    expect(field.economy.total.div(plain.economy.total).toNumber()).toBeCloseTo(field.analysis.factors!.global, 9)
    expect(legacy.economy.total.gt(field.economy.total)).toBe(true)
  })

  it('separates depth and amplifier-follow rewards and retains affordable permanent steps', () => {
    const g = new Game(); g.state.ward = 6; g.state.research.push('r.sub', 'r.sub.follow')
    g.invalidate()
    const follow = g.stats.get('amp.follow')
    for (const slot of [0, 1, 2, 3, 4, 5]) g.state.flags[`album.${slot}.3`] = 1
    g.invalidate()
    expect(g.economicSubDepth()).toBe(10); expect(g.stats.get('amp.follow')).toBe(follow)
    expect(g.upgradeCost('u.law.force', 1).div(g.upgradeCost('u.law.force', 0)).toNumber()).toBeCloseTo(1000, 8)
  })
})

describe('v5 earned-right preservation', () => {
  it.each([
    ['just-sub', { reference: 100, power: 0 }],
    ['ward5', { reference: 1e5, power: .75 }],
    ['work6', { reference: 1e8, power: .75 }],
  ])('keeps legacy coupling and earned wallets at %s and migrates idempotently', (label, earned) => {
    const raw = JSON.parse(archive(label)), g = new Game(deserialize(JSON.stringify(raw)))
    expect(g.subTransfer().coupling).toBe('legacy')
    expect(g.subTransfer().reference).toBeGreaterThanOrEqual(earned.reference)
    expect(g.subTransfer().power).toBeGreaterThanOrEqual(earned.power)
    const rate = g.rate('aether'), independent = independentProduction(g).aether
    expect(rate.gt(0)).toBe(true)
    expect(rate.sub(independent).abs().div(rate.abs().max(1)).toNumber()).toBeLessThan(1e-9)
    for (const [id, value] of Object.entries(raw.res)) expect(g.state.res[id].eq(new Decimal(value as string))).toBe(true)
    expect(g.state.upgrades).toEqual(raw.upgrades)
    const saved = serialize(g.state); expect(serialize(deserialize(saved))).toBe(saved)
  })

  it('does not grant legacy powers to a save which has not learned subarrays', () => {
    const g = new Game(deserialize(archive('entry')))
    expect(g.subTransfer().coupling).toBe('source')
    expect(g.hasResearch('r.sub.resonance')).toBe(false)
  })
})
