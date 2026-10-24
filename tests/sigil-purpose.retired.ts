import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape, cloneDoc, geometryDoc, sameDoc, updateShape, withPurpose } from '../src/core/sigil/ops'
import { analyzeProcessing } from '../src/core/ink/processing'
import { deserialize, serialize, exportDesign, importDesign } from '../src/core/save/save'
import { validateDesignPackage } from '../src/core/save/designPackage'
import { previewKey } from '../src/ui/studio/previewCache'
import { settleEconomy } from '../src/core/sigil/economy'

const ctx = defaultContext({ capacity: 355, precision: .00001, wardTier: 6, ruleState: () => 'mastered',
  ink: { coverage: .1, power: 1, similar: true, opposite: true, geometry: true, processingStage: 6, processingMethods: 4 } })
function circles() {
  const d = addShape(emptyDoc(), 'circle', { cx: -.2, cy: 0, r: .5 }).doc
  return addShape(d, 'circle', { cx: .2, cy: 0, r: .5 }).doc
}
function game() {
  const g = new Game(); g.state.ward = 6; g.state.flags['ink.0'] = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 355, precision: .00001, symCap: 24, junctionCap: 40, ward: 6, subDepth: 10 } }
  g.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.state.upgrades['u.slots'] = 5; g.invalidate(); return g
}

describe('persisted amplifier and processing purpose', () => {
  it('keeps intersecting old amplifiers, switches by intent and gives cores priority', () => {
    const doc = circles(), amp = analyze(doc, ctx), processing = withPurpose(doc, 'processing')
    expect(amp.kind).toBe('amplifier'); expect(amp.m).toBeGreaterThan(1); expect(amp.T).toBeGreaterThan(0)
    expect(amp.purposeSwitchable).toBe(true)
    expect(analyze(processing, ctx).kind).toBe('processing'); expect(analyzeProcessing(processing, 'fire', ctx).factor).toBeGreaterThan(0)
    expect(analyzeProcessing(doc, 'fire', ctx).factor).toBe(0)
    expect(processing.shapes).toBe(doc.shapes)
    const back = analyze(withPurpose(processing, 'amplifier'), ctx)
    expect(back.m).toBe(amp.m); expect(back.T).toBe(amp.T)
    const generator = addShape(processing, 'tri', { cx: 0, cy: 0, R: .25, rot: 0 }).doc
    expect(analyze(generator, ctx).kind).toBe('generator'); expect(analyzeProcessing(generator, 'fire', ctx).factor).toBe(0)
  })
  it('only allows dual-purpose structures, including when a processing preference is retained', () => {
    const first = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
    const cases = [emptyDoc(), first, addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc,
      addShape(first, 'circle', { cx: 0, cy: 0, r: .25 }).doc,
      addShape(first, 'circle', { cx: 1, cy: 0, r: .5 }).doc,
      addShape(first, 'circle', { cx: 1.1, cy: 0, r: .5 }).doc,
      addShape(first, 'circle', { cx: 0, cy: 0, r: .5 }).doc]
    for (const doc of cases) for (const purpose of ['amplifier', 'processing'] as const) {
      const a = analyze(withPurpose(doc, purpose), ctx)
      expect(a.kind).toBe('amplifier'); expect(a.purposeSwitchable).toBe(false)
    }
    const processing = withPurpose(circles(), 'processing')
    const invalid = updateShape(processing, processing.shapes[1].id, { cx: 1.1, cy: 0, r: .5 })
    expect(invalid.purpose).toBe('processing')
    expect(analyze(invalid, ctx).kind).toBe('amplifier')
    expect(analyzeProcessing(invalid, 'fire', ctx).factor).toBe(0)
    const repaired = updateShape(invalid, invalid.shapes[1].id, { cx: .2, cy: 0, r: .5 })
    expect(analyze(repaired, ctx).kind).toBe('processing')
    expect(analyze(repaired, ctx).purposeSwitchable).toBe(true)
    const core = addShape(processing, 'tri', { cx: 0, cy: 0, R: .25, rot: 0 }).doc
    expect(analyze(core, ctx).purposeSwitchable).toBe(false)
  })
  it('retains purpose through editing and separates previews with identical strokes', () => {
    const amp = circles(), doc = withPurpose(amp, 'processing')
    expect(cloneDoc(doc).purpose).toBe('processing'); expect(geometryDoc(doc).purpose).toBe('processing')
    expect(sameDoc(amp, doc)).toBe(false)
    expect(previewKey(amp, 'ctx', 'deps')).not.toBe(previewKey(doc, 'ctx', 'deps'))
    expect(updateShape(doc, doc.shapes[0].id, { cx: -.21, cy: 0, r: .5 }).purpose).toBe('processing')
  })
  it('retains spatial pigment bonuses when a geometry-only preview is adopted', () => {
    const d = circles(), doc = { ...d, shapes: d.shapes.map((s, i) => ({ ...s,
      ink: [{ from: 0, to: 1, amounts: { [i ? 'water' : 'fire']: 10 } }] })) }
    const original = settleEconomy(analyze(doc, ctx), ctx, undefined, true, undefined, doc).economy.amplifierInk!
    const preview = settleEconomy(analyze(geometryDoc(doc), ctx), ctx, undefined, true, undefined, doc).economy.amplifierInk!
    expect(preview.gain).toEqual(original.gain)
    const processing = withPurpose(doc, 'processing'), back = withPurpose(processing, 'amplifier')
    const resumed = settleEconomy(analyze(geometryDoc(back), ctx), ctx, undefined, true, undefined, back).economy.amplifierInk!
    expect(resumed.gain).toEqual(original.gain)
    const washed = { ...back, shapes: back.shapes.map(s => ({ ...s, ink: undefined })) }
    const bare = settleEconomy(analyze(geometryDoc(back), ctx), ctx, undefined, true, undefined, washed).economy.amplifierInk
    expect(bare?.gain.fire ?? 1).toBe(1)
  })
  it('preserves purpose in saves and both sharing formats', () => {
    const g = game(), doc = withPurpose(circles(), 'processing'), id = g.createDesign('加工稿', doc)
    expect(new Game(deserialize(serialize(g.state))).state.designs[id].doc.purpose).toBe('processing')
    expect(importDesign(exportDesign('加工稿', doc)).doc.purpose).toBe('processing')
    const bundle = { version: 1 as const, kind: 'design' as const, name: '加工稿', roots: [1], designs: [{ id: 1, name: '加工稿', doc }] }
    expect(validateDesignPackage(bundle).designs[0].doc.purpose).toBe('processing')
    expect(() => validateDesignPackage({ ...bundle, designs: [{ ...bundle.designs[0], doc: { ...doc, purpose: 'bad' } }] })).toThrow()
  })
  it('recovers old amplifier instances and only infers processing from exclusive ink-device bindings', () => {
    const g = game(), amp = g.createDesign('旧增幅', circles()), proc = g.createDesign('旧加工', circles()), idle = g.createDesign('旧库存', circles())
    g.addNode('sigil', 0, 0, amp)
    const device = g.addNode('ink-dyer', 0, 0)!
    g.state.blueprint.nodes.find(n => n.id === device)!.design = proc
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.analysisFor(amp)!.kind).toBe('amplifier')
    expect(restored.analysisFor(idle)!.kind).toBe('amplifier')
    expect(restored.state.designs[proc].doc.purpose).toBe('processing')
    expect(restored.analysisFor(proc)!.kind).toBe('processing')
    const conflict = g.addNode('ink-dyer', 0, 0)!
    g.state.blueprint.nodes.find(n => n.id === conflict)!.design = amp
    expect(new Game(deserialize(serialize(g.state))).state.designs[amp].doc.purpose).toBe('amplifier')
  })
  it('keeps blueprint links through save and resumes amplification after switching back', () => {
    const g = game(), source = g.createDesign('供给', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    const doc = circles(), id = g.createDesign('交叠增幅', doc)
    const gen = g.addNode('sigil', 0, 0, source)!, amp = g.addNode('sigil', 200, 0, id)!
    expect(g.connect(gen, 'fire', amp, 'in')).toBeTruthy()
    const links = JSON.stringify(g.state.blueprint.links), rate = g.rate('fire')
    expect(rate.gt(0)).toBe(true)
    expect(g.saveDesign(id, withPurpose(doc, 'processing'))).toBe(true)
    expect(JSON.stringify(g.state.blueprint.links)).toBe(links)
    expect(g.productionShape(id)!.kind).toBe('processing')
    expect(g.saveDesign(id, withPurpose(doc, 'amplifier'))).toBe(true)
    expect(JSON.stringify(g.state.blueprint.links)).toBe(links)
    expect(g.rate('fire').eq(rate)).toBe(true)
  })
  it('uses the fixed trial purpose independently of the saved use', () => {
    const g = game(), doc = circles()
    const a = g.trialCheck('t.ink.yield', doc)!, b = g.trialCheck('t.ink.yield', withPurpose(doc, 'processing'))!
    expect(a.score).toBeGreaterThan(0); expect(a.score).toBe(b.score); expect(a.a.kind).toBe('processing')
    expect(g.trialCheck('t.circles', withPurpose(doc, 'processing'))!.a.kind).toBe('amplifier')
  })
})
