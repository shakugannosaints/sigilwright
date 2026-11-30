import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { settleInscription } from '../src/core/sigil/inscription-settle'
import { addShape } from '../src/core/sigil/ops'
import { ELEMENTS, emptyDoc, type AnalyzeContext, type ElementId, type SigilDoc } from '../src/core/sigil/types'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

const ins = { slots: 36, cap: 3, a: BAL.inscription.a, p: BAL.inscription.p, capRatio: BAL.inscription.capRatio }
const ctx = defaultContext({ wardTier: 6, capacity: 2000, precision: .005, symCap: 40, ins })
const shape = (d: SigilDoc, prim: string, p: Record<string, number>) => addShape(d, prim, p).doc
const amp = shape(shape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }), 'circle', { cx: 0, cy: 0, r: .7 })
let fusion = shape(shape(emptyDoc(), 'circle', { cx: -.25, cy: 0, r: .5 }), 'circle', { cx: .25, cy: 0, r: .5 })
fusion = shape(shape(fusion, 'tri', { cx: -.45, cy: 0, R: .18, rot: Math.PI / 2 }), 'square', { cx: .45, cy: 0, R: .18, rot: Math.PI / 2 })

function equivalent(doc: SigilDoc, context: AnalyzeContext, text: string, worker = false) {
  const geometry = analyze(doc, context)
  const base = worker ? unpackPreview(structuredClone(packPreview(1, geometry))) : geometry
  const applied = [...base.features.applied]
  const result = settleInscription(base, { ...doc, ins: { text } }, context)
  const expected = analyze({ ...doc, ins: { text } }, context)
  for (const key of ['output', 'total', 'm', 'T', 'factors', 'capacity', 'eta', 'geometricFour', 'ins', 'lines', 'unknown', 'pending', 'cores', 'named'] as const) {
    expect(result[key], key).toEqual(expected[key])
  }
  expect(result.features.points).toBe(base.features.points)
  expect([...base.features.applied]).toEqual(applied)
}

describe('inscription settlement reuses geometry without changing scoring', () => {
  for (const [name, doc] of [['generator', R.named.get('named.hexagram')!.sample!()], ['amplifier', amp], ['confluence', fusion]] as const) {
    it(`${name}: every house, grammar and over-capacity results equal full analysis`, () => {
      for (const capacity of [2000, .2]) for (const text of ['ABC DEF GHI KLM NOP QRS TUV XYZ', 'ABCABCABCABC', 'XYZXYZ', 'TUVTUV', '', '…']) {
        equivalent(doc, { ...ctx, capacity }, text)
      }
    })
    it(`${name}: worker transfer and undiscovered rules keep the same result`, () => {
      equivalent(doc, { ...ctx, capacity: .2, ruleState: id => id.startsWith('ins.') || id === 'dv.confluence' ? 'unknown' : 'mastered' }, 'ABC DEF GHI KLM NOP QRS TUV XYZ', true)
    })
    it(`${name}: removes a saved inscription and settles a replacement without compounding its old rewards`, () => {
      for (const capacity of [2000, .2]) for (const text of ['ABC DEF GHI KLM NOP QRS TUV XYZ', 'XYZXYZ', 'TUVTUV']) {
        const context = { ...ctx, capacity }, full = analyze({ ...doc, ins: { text } }, context)
        const base = unpackPreview(structuredClone(packPreview(1, full)))
        const plain = settleInscription(base, doc, context), expected = analyze(doc, context)
        for (const key of ['output', 'total', 'm', 'capacity', 'eta', 'ins', 'lines', 'unknown', 'pending', 'cores'] as const)
          expect(plain[key], key).toEqual(expected[key])
        expect(plain.features.applied).toEqual(expected.features.applied)
        const changed = { ...doc, ins: { text: 'ABCXYZTUV' } }
        const result = settleInscription(base, changed, context), replacement = analyze(changed, context)
        expect(result.output).toEqual(replacement.output); expect(result.m).toEqual(replacement.m)
        expect(result.ins).toEqual(replacement.ins)
      }
    })
  }
  it('keeps locked inscriptions inert', () => {
    equivalent(fusion, { ...ctx, ins: undefined }, 'XYZABC')
  })
  it('keeps earned amplifier structure when adding, replacing or removing a capacity inscription', () => {
    const context = { ...ctx, capacity: 4, ruleState: (id: string) => id === 'amp.outlets' ? 'unknown' as const : 'mastered' as const }
    let doc = emptyDoc()
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3
      doc = shape(doc, 'circle', { cx: .55 * Math.cos(a), cy: .55 * Math.sin(a), r: .275 })
      doc = shape(doc, 'ray', { x: .825 * Math.cos(a), y: .825 * Math.sin(a), a })
    }
    const inscribed = { ...doc, ins: { text: 'TUVTUV XYZXYZ' } }
    const full = analyze(inscribed, context)
    expect(full.capacity).toBeGreaterThan(context.capacity)
    expect(full.factors?.structureWeight).toBeGreaterThan(0)
    expect(full.factors?.structureThroughput).toBeGreaterThan(0)
    expect(full.lines.find(l => l.rule === 'amp.outlets')?.active).toBe(false)
    const saved = unpackPreview(structuredClone(packPreview(1, full)))
    const plain = settleInscription(saved, doc, context)
    for (const next of [doc, inscribed, { ...doc, ins: { text: 'TUVTUV' } }]) {
      const expected = analyze(next, context)
      for (const result of [settleInscription(plain, next, context), settleInscription(saved, next, context)]) {
        expect(result.m).toBe(expected.m)
        expect(result.T).toBe(expected.T)
        expect(result.factors).toEqual(expected.factors)
        expect(result.ins).toEqual(expected.ins)
      }
    }
  })
  it('settles imported cores once, without multiplying parent globals twice', () => {
    const sub: AnalyzeContext['sub'] = () => ({ output: Object.fromEntries(ELEMENTS.map(e => [e, e === 'fire' ? 8 : 0])) as Record<ElementId, number>, total: 8, load: 3, expandedLoad: 3, sym: 1 })
    const doc = shape(amp, 'sub', { cx: 0, cy: 0, r: .3, rot: 0, did: 1 })
    equivalent(doc, { ...ctx, sub, capacity: .2 }, 'XYZABC', true)
  })
})
