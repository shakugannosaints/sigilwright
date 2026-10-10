import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { addShape, deleteShapes, moveShapes } from '../src/core/sigil/ops'
import { emptyDoc, FUSED_ELEMENTS, FUSIONS, type SigilDoc } from '../src/core/sigil/types'
import { N0_STUDIES, inkUnlocked } from '../src/core/ink/progression'
import { colorAffinity, coreInkMultiplier, inkBill, paintInterval, pigmentColor, pigmentRGB, pigmentSamples, pigmentTotals } from '../src/core/ink/pigment'
import { inkTotal, type InkAmounts } from '../src/core/ink/types'
import { flowInk } from '../src/core/ink/flow'
import { shapePaths } from '../src/core/ink/paths'
import { deserialize, exportDesign, exportSave, importDesign, importSave, serialize } from '../src/core/save/save'
import { buildDesignPackage, exportDesignPackage, importDesignPackage } from '../src/core/save/designPackage'
import { SavePartsBuilder, joinSave } from '../src/core/save/parts'
import { executeTestCode } from '../src/content/testing/cheats'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'

const tri = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
function graduate(studies = true) {
  const g = new Game()
  g.state.flags.started = 1; g.state.flags.ending = 1; g.state.ward = 6
  g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink' && (studies || !N0_STUDIES.includes(r.id))).map(r => r.id)
  for (const r of R.research.all()) if (g.state.research.includes(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e400')
  g.invalidate()
  return g
}
function enter() {
  const g = graduate(), local = tri(), id = g.createDesign('回环', local)
  const doc = addShape(local, 'sub', { did: Number(id.slice(1)), cx: -.25, cy: .1, r: .35, rot: 0 }).doc
  g.saveDesign(id, doc)
  return { g, id, doc }
}
function unlockInks(g: Game) {
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e500')
  for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer']) expect(g.research(`r.ink.${id}`)).toBe(true)
}
function colored(doc: SigilDoc, amounts: InkAmounts = { fire: 2 }) {
  return { ...doc, shapes: doc.shapes.map((s, i) => i === 0 ? paintInterval(s, .1, .3, amounts) : s) }
}

describe('graduation to ℵ₀', () => {
  it('executes the fifty-minute time code after a real ℵ₀ transition', () => {
    const { g } = enter()
    expect(g.state.inkWorld).toBeDefined()
    const time = g.state.life.playTime
    expect(executeTestCode(g, 'fkxqsvivo50')).toBe(true)
    expect(g.state.life.playTime).toBeCloseTo(time + 3000, 8)
    expect(g.state.res['ink.raw'].toNumber()).toBeCloseTo(1.5, 8)
  })

  it('reveals the paid boundary route at graduation, without revealing the ink route early', () => {
    const g = graduate(false)
    for (const id of N0_STUDIES) {
      expect(g.researchVisible(id)).toBe(true)
      expect(g.researchReady(id)).toBe(true)
      g.state.res.insight = new Decimal(R.research.must(id).cost.insight).mul(2)
      const before = g.state.res.insight
      expect(g.research(id)).toBe(true)
      expect(g.state.res.insight.lt(before)).toBe(true)
    }
    expect(g.precision()).toBe(0)
    expect(g.researchVisible('r.ink.foundation')).toBe(false)
    expect(g.state.inkWorld).toBeUndefined()
    const fresh = new Game()
    expect(N0_STUDIES.every(id => !fresh.researchVisible(id))).toBe(true)
  })
  it('requires all studies, one contracting self-reference, a contributing core and an actual resolved save', () => {
    const g = graduate(false), local = tri(), id = g.createDesign('探索', local)
    const doc = addShape(local, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .35, rot: 0 }).doc
    expect(g.analyzeDoc(doc, id)).toBeDefined()
    expect(g.state.inkWorld).toBeUndefined()
    g.saveDesign(id, doc)
    expect(g.state.inkWorld).toBeUndefined()
    for (const study of N0_STUDIES) g.research(study)
    g.saveDesign(id, doc, undefined, true)
    expect(g.state.inkWorld).toBeUndefined()
    g.saveDesign(id, addShape(doc, 'sub', { did: Number(id.slice(1)), cx: 0, cy: -.5, r: .25, rot: 0 }).doc)
    expect(g.state.inkWorld).toBeUndefined()
    g.saveDesign(id, { ...doc, shapes: doc.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, r: 1 } } : s) })
    expect(g.state.inkWorld).toBeUndefined()
    g.saveDesign(id, { ...doc, shapes: doc.shapes.filter(s => s.prim === 'sub') })
    expect(g.state.inkWorld).toBeUndefined()
    g.saveDesign(id, doc)
    expect(g.state.inkWorld?.sourceId).toBe(id)
  })
  it('resets investments and research but retains tools, exploration and usable diagrams', () => {
    const g = graduate(), local = tri(), id = g.createDesign('原作', local)
    const finite = g.createDesign('有限生成阵', tri())
    g.state.upgrades['u.slots'] = 4; g.state.stars.push('s.1'); g.state.techniques.push('rotate')
    const before = g.productionShape(id)!, rights = g.ctx(), tools = g.isUnlocked('prim', 'hex')
    const entered = vi.fn()
    g.bus.on('ink:entered', entered)
    const oldMana = g.state.res.mana.toString()
    g.saveDesign(id, addShape(local, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .35, rot: 0 }).doc)
    expect(g.state.inkWorld).toBeDefined()
    expect(g.state.flags.started).toBe(1)
    expect(g.state.research).toEqual([])
    expect(g.state.upgrades).toEqual({})
    expect(g.state.stars).toEqual([])
    expect(g.state.techniques).toContain('rotate')
    expect(g.state.res.mana.eq(0)).toBe(true)
    expect(g.state.res['ink.raw'].eq(1)).toBe(true)
    expect(g.isUnlocked('prim', 'hex')).toBe(tools)
    expect(g.ctx().capacity).toBeGreaterThanOrEqual(rights.capacity)
    expect(g.ctx().wardTier).toBe(rights.wardTier)
    expect(g.productionShape(id)?.kind).toBe(before.kind)
    expect(g.researchVisible('r.ink.foundation')).toBe(true)
    expect(g.state.blueprint.nodes.map(n => n.type)).toEqual(['condenser', 'ink-source'])
    expect(g.state.blueprint.links).toEqual([])
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(g.state.flags['ink.entryPending']).toBe(1)
    expect(entered).toHaveBeenCalledWith(expect.objectContaining({ id, resources: expect.objectContaining({ mana: oldMana }) }))
    const restored = new Game(importSave(exportSave(g.state)))
    expect(restored.state.flags['ink.entryPending']).toBe(1)
    expect(restored.state.res['ink.raw'].eq(1)).toBe(true)
    const placed = g.addNode('sigil', 160, 160, finite, { combined: 1 })!
    expect(g.connect(placed, 'out', 'n1', 'in')).toBeTruthy()
    expect(g.rate('mana').gt(0)).toBe(true)
    for (const link of g.state.blueprint.links) expect(g.flow.nodes.get(link.from)?.ports.some(p => p.id === link.fromPort && p.dir === 'out')).toBe(true)
    const studyCount = g.state.research.length
    g.saveDesign(id, g.state.designs[id].doc)
    expect(g.state.research).toHaveLength(studyCount)
    expect(entered).toHaveBeenCalledTimes(1)
    expect(g.state.res['ink.raw'].eq(1)).toBe(true)
  })
  it('keeps a unique replaceable source with one starter ink and very slow natural production', () => {
    const { g } = enter(), source = g.state.blueprint.nodes.find(n => n.type === 'ink-source')!
    expect(g.canDuplicateNodes([source.id])).toBe(false)
    expect(g.addNode('ink-source', 0, 0)).toBeNull()
    expect(g.duplicateNodes([source.id])).toEqual([])
    g.state.upgrades['u.focus'] = 100; g.invalidate()
    expect(g.rate('ink.raw').toNumber()).toBeCloseTo(.01 / 60, 10)
    g.simulate(60)
    expect(g.state.res['ink.raw'].toNumber()).toBeCloseTo(1.01, 8)
    const bp = structuredClone(g.state.blueprint)
    bp.nodes.push({ ...source, id: 'duplicate' }); g.setBlueprint(bp)
    expect(g.state.blueprint.nodes.filter(n => n.type === 'ink-source')).toHaveLength(1)
    g.removeNodes([source.id])
    expect(g.rate('ink.raw').eq(0)).toBe(true)
    expect(g.addNode('ink-source', 0, 0)).toBeDefined()
    expect(g.rate('ink.raw').toNumber()).toBeCloseTo(.01 / 60, 10)
    expect(g.state.res['ink.raw'].toNumber()).toBeCloseTo(1.01, 8)
    expect(new Game(importSave(exportSave(g.state))).state.res['ink.raw'].toNumber()).toBeCloseTo(1.01, 8)
  })
  it('keeps cheats as pre-ink unlocks, with no retired ℵ₁ tools or cheat', () => {
    const g = new Game()
    executeTestCode(g, 'blacksheepwall')
    expect(N0_STUDIES.every(id => g.hasResearch(id))).toBe(true)
    expect(g.hasResearch('r.ink.foundation')).toBe(false)
    expect(g.state.inkWorld).toBeUndefined()
    expect(executeTestCode(g, 'thereisnospoon')).toBe(false)
    for (const id of ['r.infinity.input', 'r.infinity.transfer', 'r.infinity.limit', 'r.infinity.solutions']) expect(R.research.has(id)).toBe(false)
  })
})

describe('retained pigment and atomic payment', () => {
  it('charges new pigments; layering changes color, and cleaning removes only its interval', () => {
    const doc = tri(), red = colored(doc), mixed = colored(red, { fire: 0, water: 2 })
    expect(inkBill(doc, red)).toEqual({ 'ink.fire': 2 })
    expect(inkBill(red, mixed)).toEqual({ 'ink.water': 2 })
    expect(pigmentRGB(mixed.shapes[0].ink![0].amounts)).not.toEqual(pigmentRGB(red.shapes[0].ink![0].amounts))
    const wash = { ...mixed, shapes: [paintInterval(mixed.shapes[0], .1, .2)] }
    expect(inkBill(mixed, wash)['ink.raw']).toBeCloseTo(2)
    expect(inkTotal(pigmentTotals(wash))).toBeCloseTo(2)
    expect(inkTotal(pigmentTotals(mixed))).toBe(4)
  })
  it('previews for free; insufficient saving, deletion, duplication and imports leave the game unchanged', () => {
    const { g } = enter(); unlockInks(g)
    const id = g.createDesign('彩阵', tri()), paint = colored(g.state.designs[id].doc)
    g.state.res['ink.fire'] = new Decimal(1)
    const before = serialize(g.state)
    expect(g.saveDesign(id, paint)).toBe(false)
    expect(serialize(g.state)).toBe(before)
    g.state.res['ink.fire'] = new Decimal(2)
    expect(g.saveDesign(id, paint)).toBe(true)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    g.state.res['ink.raw'] = new Decimal(1)
    const saved = serialize(g.state)
    expect(g.deleteDesign(id)).toBe(false)
    expect(g.saveDesign(id, deleteShapes(paint, ['s1']))).toBe(false)
    expect(() => g.createDesign('复制', paint)).toThrow('ink.insufficient')
    const bundle = buildDesignPackage(g.state, [id], '彩阵', 'design')
    expect(() => g.importDesignBundle(bundle)).toThrow('ink.insufficient')
    expect(serialize(g.state)).toBe(saved)
    g.state.res['ink.raw'] = new Decimal(2)
    expect(g.deleteDesign(id)).toBe(true)
    expect(g.state.res['ink.raw'].eq(0)).toBe(true)
  })
  it('retains pigment through transforms, bills historical restoration and copied shapes, and never mutates drafts', () => {
    const { g } = enter(); unlockInks(g)
    const plain = tri(), id = g.createDesign('预算', plain), paint = colored(plain)
    g.saveDesign(id, paint)
    const moved = moveShapes(paint, ['s1'], { x: .01, y: .01 })
    expect(inkBill(paint, moved)).toEqual({})
    const shrunk = { ...paint, shapes: paint.shapes.map(s => ({ ...s, p: { ...s.p, R: s.p.R / 10 } })) }
    expect(inkBill(paint, shrunk)).toEqual({})
    expect(inkTotal(pigmentTotals(shrunk))).toBe(2)
    expect(g.saveDesign(id, plain)).toBe(true)
    expect(inkBill(g.state.designs[id].doc, paint)).toEqual({ 'ink.fire': 2 })
    const guide = { ...paint, shapes: paint.shapes.map(s => ({ ...s, guide: true })) }
    expect(g.saveDesign(id, guide)).toBe(true)
    expect(guide.shapes[0].ink).toBeDefined()
    expect(g.state.designs[id].doc.shapes[0].ink).toBeUndefined()
  })
  it('preserves painted drawings and new progression through save parts, shares, bundles and drafts', () => {
    const { g } = enter(); unlockInks(g)
    const paint = colored(tri()), id = g.createDesign('彩色原作', paint)
    g.state.studioDraft = { designId: id, name: '草稿', doc: paint }
    const image = { ...new SavePartsBuilder().capture(g.state), seq: 1 }
    for (const state of [importSave(exportSave(g.state)), deserialize(joinSave(image)!)]) {
      expect(state.inkWorld).toEqual(g.state.inkWorld)
      expect(state.designs[id].doc).toEqual(paint)
      expect(state.studioDraft?.doc).toEqual(paint)
    }
    expect(importDesign(exportDesign('彩阵', paint)).doc).toEqual(paint)
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [id], '彩阵', 'design')))
    expect(bundle.designs[0].doc).toEqual(paint)
    const malformed = JSON.parse(serialize(g.state)); malformed.designs[id].doc.shapes[0].ink[0].amounts.fire = -1
    expect(() => deserialize(JSON.stringify(malformed))).toThrow('ink')
  })
})

describe('path coverage, flow and economic coloring', () => {
  it.each(FUSED_ELEMENTS)('matches %s element labels, premixed ink and equal-parts layered pigments', element => {
    const [a, b] = FUSIONS[element], layered = { [a]: 1, [b]: 1 }, premixed = { [element]: 2 }
    const color = R.resources.must(element).color
    expect(R.resources.must(`ink.${element}`).color).toBe(color)
    expect(pigmentColor(layered)).toBe(color)
    expect(pigmentColor(premixed)).toBe(color)
    expect(colorAffinity(layered, element)).toBeCloseTo(1, 12)
    expect(colorAffinity(premixed, element)).toBeCloseTo(1, 12)
    for (let i = 0; i < 3; i++) expect(pigmentRGB(layered)[i]).toBeCloseTo(pigmentRGB(premixed)[i], 12)
  })
  it('measures circle arc length, conserves doses, stays in the connected component and respects selection', () => {
    const circle = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .4 }).doc
    const flow = flowInk(circle, { x: .4, y: 0 }, { water: 2 })
    expect(flow.length).toBeCloseTo(.2, 8)
    expect(inkTotal(pigmentTotals(flow.doc))).toBeCloseTo(2, 7)
    expect(shapePaths(circle.shapes[0])[0].total).toBeCloseTo(2 * Math.PI * .4)
    const a = addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
    const doc = addShape(a, 'segment', { x1: -.5, y1: .3, x2: .5, y2: .3 }).doc
    const result = flowInk(doc, { x: 0, y: 0 }, { fire: 50 })
    expect(result.used).toBeCloseTo(10)
    expect(result.doc.shapes[1].ink).toBeUndefined()
    expect(flowInk(doc, { x: 0, y: 0 }, { fire: 1 }, .1, []).used).toBe(0)
  })
  it('splits at genuine junctions with the same outcome regardless of drawing order', () => {
    const a = addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
    const doc = addShape(a, 'segment', { x1: 0, y1: -.5, x2: 0, y2: .5 }).doc
    const forward = flowInk(doc, { x: 0, y: 0 }, { fire: 4 }), reverse = flowInk({ ...doc, shapes: [...doc.shapes].reverse() }, { x: 0, y: 0 }, { fire: 4 })
    expect(forward.length).toBeCloseTo(.4)
    for (const s of forward.doc.shapes) expect(inkTotal(pigmentTotals({ shapes: [s], nextSeq: 1 }))).toBeCloseTo(2, 8)
    expect(Object.fromEntries(forward.doc.shapes.map(s => [s.id, s.ink]))).toEqual(Object.fromEntries(reverse.doc.shapes.map(s => [s.id, s.ink])))
  })
  it('can save a flowing brush using exactly its requested pigment stock', () => {
    const { g } = enter(); unlockInks(g)
    const doc = tri(), id = g.createDesign('恰好一滴', doc)
    g.state.res['ink.water'] = new Decimal(1)
    const paint = flowInk(doc, { x: .3, y: -.17 }, { water: 1 })
    expect(pigmentTotals(paint.doc).water).toBeLessThanOrEqual(1)
    expect(g.saveDesign(id, paint.doc)).toBe(true)
    expect(g.state.res['ink.water'].gte(0)).toBe(true)
  })
  it('gives spatial color matching a real production benefit while keeping geometric quality fixed', () => {
    const { g } = enter(); unlockInks(g)
    const plain = tri(), id = g.createDesign('产出比较', plain)
    const base = g.economicForDesign(id)!.output.fire, quality = g.productionShape(id)!.quality
    expect(g.inspectEconomicDoc(plain, id)!.inspection.nodes[0].ink).toBeUndefined()
    const red = colored(plain), blue = colored(plain, { fire: 0, water: 2 })
    g.saveDesign(id, blue); const mismatched = g.economicForDesign(id)!.output.fire
    const blueInk = g.inspectEconomicDoc(blue, id)!.inspection.nodes[0].ink!
    expect(blueInk).toHaveLength(1)
    expect(blueInk[0]).toMatchObject({ index: 1, element: 'fire', shapeIds: ['s1'], kind: 'color' })
    expect(mismatched.div(base).toNumber()).toBeCloseTo(blueInk[0].multiplier, 12)
    g.saveDesign(id, red); const matched = g.economicForDesign(id)!.output.fire
    const redInk = g.inspectEconomicDoc(red, id)!.inspection.nodes[0].ink!
    expect(matched.div(base).toNumber()).toBeCloseTo(redInk[0].multiplier, 12)
    expect(redInk[0].multiplier).toBeGreaterThan(blueInk[0].multiplier)
    expect(matched.gt(mismatched)).toBe(true)
    expect(mismatched.gt(base)).toBe(true)
    expect(g.productionShape(id)!.quality).toBe(quality)
    const c = g.analysisFor(id)!.cores.find(c => c.core.element === 'fire')!.core
    const small = { ...red, shapes: red.shapes.map(s => ({ ...s, p: { ...s.p, R: .06 } })) }
    expect(coreInkMultiplier(pigmentSamples(small), { ...c, circumR: .06 }, 1)).toBeLessThanOrEqual(8)
  })
  it('excludes ordinary parent color from child output, then enables bounded dedicated coupling', () => {
    const { g } = enter(); unlockInks(g)
    const child = g.createDesign('内层', colored(tri())), parentDoc = addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
    const outer = addShape(parentDoc, 'circle', { cx: 0, cy: 0, r: .4 }).doc, id = g.createDesign('母阵', outer)
    const base = g.economicForDesign(id)!.output.fire
    const paint = { ...outer, shapes: outer.shapes.map(s => s.prim === 'circle' ? paintInterval(s, 0, 1, { fire: 4 }) : s) }
    g.saveDesign(id, paint)
    expect(g.economicForDesign(id)!.output.fire.eq(base)).toBe(true)
    const before = g.inspectEconomicDoc(paint, id)!.inspection
    expect(before.nodes[0].ink).toBeUndefined()
    expect(before.nodes[1].ink![0]).toMatchObject({ kind: 'color', element: 'fire' })
    expect(g.research('r.ink.similar')).toBe(true)
    const same = g.economicForDesign(id)!.output.fire
    const sameInk = g.inspectEconomicDoc(paint, id)!.inspection.nodes[0].ink!
    expect(sameInk).toHaveLength(1)
    expect(sameInk[0]).toMatchObject({ kind: 'similar', element: 'fire', shapeIds: ['s1'] })
    expect(same.div(base).toNumber()).toBeCloseTo(sameInk[0].multiplier, 12)
    expect(same.gt(base)).toBe(true)
    expect(same.lt(base.mul(10))).toBe(true)
    expect(g.research('r.ink.opposite')).toBe(true)
    const contrast = { ...paint, shapes: paint.shapes.map(s => s.prim === 'sub' ? { ...s, p: { ...s.p, inkPhase: 1 } } : s) }
    g.saveDesign(id, contrast)
    expect(g.economicForDesign(id)!.output.fire.lt(same)).toBe(true)
    // Exactly matching paint supplies no contrasting-color gain.
    expect(g.inspectEconomicDoc(contrast, id)!.inspection.nodes[0].ink).toBeUndefined()
    const contrasting = { ...contrast, shapes: contrast.shapes.map(s => s.prim === 'circle'
      ? paintInterval(paintInterval(s, 0, 1), 0, 1, { water: 4 }) : s) }
    g.saveDesign(id, contrasting)
    const oppositeInk = g.inspectEconomicDoc(contrasting, id)!.inspection.nodes[0].ink!
    expect(oppositeInk[0]).toMatchObject({ kind: 'opposite', element: 'fire', shapeIds: ['s1'] })
    expect(g.economicForDesign(id)!.output.fire.div(base).toNumber()).toBeCloseTo(oppositeInk[0].multiplier, 12)
  })
  it('delivers current per-core ink bonuses through the worker for free drafts and changed references', () => {
    const { g } = enter(); unlockInks(g)
    const plain = tri(), child = g.createDesign('彩墨子阵', plain)
    const parent = addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
    const id = g.createDesign('引用', parent), engine = new EconomicPreviewEngine()
    const before = serialize(g.state), red = colored(plain)
    const draft = structuredClone(engine.evaluate({ seq: 1, snapshot: before, doc: red, id: child, inspect: true, compare: true }))
    expect(draft.inspection!.nodes[0].ink).toEqual(g.inspectEconomicDoc(red, child)!.inspection.nodes[0].ink)
    expect(draft.baseline!.inspection!.nodes[0].ink).toBeUndefined()
    const blue = structuredClone(engine.evaluate({ seq: 2, doc: colored(plain, { water: 2 }), id: child, inspect: true }))
    expect(blue.inspection!.nodes[0].ink![0].multiplier).toBeLessThan(draft.inspection!.nodes[0].ink![0].multiplier)
    expect(serialize(g.state)).toBe(before)
    g.saveDesign(child, red)
    const referenced = structuredClone(engine.evaluate({ seq: 3, snapshot: serialize(g.state), doc: parent, id, inspect: true }))
    expect(referenced.inspection).toEqual(g.inspectEconomicDoc(parent, id)!.inspection)
    expect(referenced.inspection!.nodes[0].ink).toBeUndefined()
    expect(referenced.inspection!.nodes[1].ink![0]).toMatchObject({ kind: 'color', element: 'fire' })
    // Out-of-bounds paint and auxiliary paint contribute no production bonus.
    const excluded = { ...plain, shapes: [plain.shapes[0],
      { ...red.shapes[0], id: 's2', seq: 2, p: { ...red.shapes[0].p, cx: 10 } },
      { ...red.shapes[0], id: 's3', seq: 3, guide: true }] }
    expect(g.inspectEconomicDoc(excluded)!.inspection.nodes[0].ink).toBeUndefined()
  })
  it('premixes without losing half the ink to overlapping coverage', () => {
    const { g } = enter(); unlockInks(g)
    const base = tri(), stacked = colored(colored(base, { fire: 1 }), { fire: 0, water: 1 }), premixed = colored(base, { fire: 0, steam: 2 })
    expect(pigmentRGB(stacked.shapes[0].ink![0].amounts)).toEqual(pigmentRGB(premixed.shapes[0].ink![0].amounts))
    expect(inkUnlocked(g, 'steam')).toBe(true)
  })
})
