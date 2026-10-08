import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { BOUNDARY_STUDIES } from '../src/content/economy/boundary-research'
import { executeTestCode } from '../src/content/testing/cheats'
import { completeDesignSolve, Game } from '../src/core/economy/game'
import { infinityContainer, infinityTemplate } from '../src/core/economy/infinity'
import { R } from '../src/core/registry'
import { buildDesignPackage, importDesignPackage, exportDesignPackage } from '../src/core/save/designPackage'
import { deserialize, exportSave, importSave, serialize, unpack } from '../src/core/save/save'
import { proveCountable } from '../src/core/sigil/boundary'
import { familyInputs, instantiateTemplate, templateMaps } from '../src/core/sigil/family'
import { buildFeatures } from '../src/core/sigil/features'
import { symmetryGeometry, geometryMatches } from '../src/core/sigil/symmetry-geometry'
import { addShape, applyConstruct, cleanOverlaps, deleteShapes, insertShapes, resolveDoc } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { buildNestedDrawing, captureNestedDocuments } from '../src/ui/sigil/nested'

const local = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
function graduate() {
  const g = new Game()
  g.state.ward = 6; g.state.flags.ending = 1
  g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'boundary' && r.branch !== 'infinity').map(r => r.id)
  for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
  for (const r of R.rules.all()) if (!r.research?.startsWith('r.infinity.')) g.state.rules[r.id] = 'mastered'
  for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e400')
  g.invalidate(); return g
}
function enter() {
  const g = graduate()
  for (const id of BOUNDARY_STUDIES) expect(g.research(id)).toBe(true)
  const id = g.createDesign('回环', local())
  const doc = addShape(local(), 'sub', { did: Number(id.slice(1)), cx: -.25, cy: .1, r: .35, rot: 0 }).doc
  g.saveDesign(id, doc)
  const container = `d${g.state.flags['infinity.container']}`, template = `d${g.state.designs[container].doc.shapes[2].p.did}`
  return { g, id, container, template }
}
function fund(g: Game) { for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e10') }
function continuation(doc: SigilDoc, x: number, q = .2) {
  const mapper = addShape(doc, 'circle', { cx: x, cy: 0, r: q }, { guide: true })
  const out = applyConstruct(mapper.doc, 's1', 'advance', { mapper: mapper.doc.shapes.at(-1)!.seq })
  out.doc.shapes.find(s => s.id === out.ids[0])!.p.familyOutput = 1
  return out.doc
}

describe('restored boundary research and saved countable breakthrough', () => {
  it('opens the five paid studies at graduation, with sequential normal purchases', () => {
    const fresh = new Game(), g = graduate()
    for (const id of BOUNDARY_STUDIES) {
      expect(R.research.must(id).disabled).not.toBe(true)
      expect(fresh.researchVisible(id)).toBe(false)
      expect(g.researchVisible(id)).toBe(true)
      expect(Object.values(g.researchCost(id)).every(n => n.gt(0))).toBe(true)
      expect(g.research(id)).toBe(true)
    }
    expect(g.precision()).toBe(0)
    expect(g.state.flags['infinity.rank']).toBeUndefined()
    expect(g.researchVisible('r.infinity.input')).toBe(false)
  })
  it.each(['blacksheepwall', 'whosyourdaddy'])('lets %s unlock prerequisites, but not infinity tools or entry', code => {
    const g = new Game()
    expect(executeTestCode(g, code)).toBe(true)
    for (const id of BOUNDARY_STUDIES) expect(g.hasResearch(id)).toBe(true)
    expect(g.state.flags['infinity.rank']).toBeUndefined()
    expect(g.isUnlocked('prim', 'sequence')).toBe(false)
    expect(g.hasResearch('r.infinity.solutions')).toBe(false)
    expect(g.state.rules['core.family']).not.toBe('mastered')
  })
  it('keeps the discarded prototype cheat unrecognized', () => {
    const g = new Game(), before = serialize(g.state)
    expect(executeTestCode(g, 'thereisnospoon')).toBe(false)
    expect(serialize(g.state)).toBe(before)
  })
  it('requires prerequisites, a resolved save, contraction and productive native geometry', () => {
    const g = graduate(), id = g.createDesign('回环', local())
    const doc = addShape(local(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
    g.saveDesign(id, doc); expect(g.state.flags['infinity.rank']).toBeUndefined()
    for (const id of BOUNDARY_STUDIES) g.research(id)
    g.saveDesign(id, doc, undefined, true); expect(g.state.flags['infinity.rank']).toBeUndefined()
    g.saveDesign(id, doc); expect(g.state.flags['infinity.rank']).toBe(1)
  })
  it('records the breakthrough when an explicitly saved pending body finishes its exact background solve', () => {
    const g = graduate(); for (const id of BOUNDARY_STUDIES) g.research(id)
    const id = g.createDesign('回环', local())
    const doc = addShape(local(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc
    g.saveDesign(id, doc, undefined, true)
    expect(g.state.flags['infinity.rank']).toBeUndefined()
    expect(completeDesignSolve(g, id, doc, g.analyzeDoc(doc, id), g.geometryContextKey(), g.designsKey())).toBe(true)
    expect(g.state.flags['infinity.rank']).toBe(1)
  })
  it('rejects repeated self-reference, empty cycles and noncontracting cycles; supports mutual recursion', () => {
    const g = graduate(); for (const id of BOUNDARY_STUDIES) g.research(id)
    const id = g.createDesign('本体', local()), did = Number(id.slice(1))
    let doc = addShape(local(), 'sub', { did, cx: -.3, cy: 0, r: .3, rot: 0 }).doc
    doc = addShape(doc, 'sub', { did, cx: .3, cy: 0, r: .3, rot: 0 }).doc
    g.saveDesign(id, doc); expect(proveCountable(id, g.state.designs, g.ctx()).reason).toBe('branching')
    g.saveDesign(id, addShape(emptyDoc(), 'sub', { did, cx: 0, cy: 0, r: .5, rot: 0 }).doc)
    expect(proveCountable(id, g.state.designs, g.ctx()).reason).toBe('empty')
    g.saveDesign(id, addShape(local(), 'sub', { did, cx: 0, cy: 0, r: 1, rot: 0 }).doc)
    expect(proveCountable(id, g.state.designs, g.ctx()).reason).toBe('notContracting')
    const other = g.createDesign('另一个', local())
    g.saveDesign(id, addShape(local(), 'sub', { did: Number(other.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc)
    g.saveDesign(other, addShape(local(), 'sub', { did, cx: 0, cy: 0, r: .5, rot: 0 }).doc)
    expect(g.state.flags['infinity.rank']).toBe(1)
  })
  it('restarts the economy while retaining drawings, discoveries, native tools and snap divisions; produces immediately', () => {
    const { g, id, container } = enter()
    expect(g.state.ward).toBe(1); expect(g.state.res.mana.eq(0)).toBe(true)
    expect(g.state.research).toEqual(['r.infinity.input'])
    expect(g.state.upgrades).toEqual({}); expect(g.state.stars).toEqual([])
    expect(g.state.designs[id].doc.shapes.some(s => s.prim === 'sub')).toBe(true)
    expect(g.isUnlocked('prim', 'sub')).toBe(true)
    expect(g.snapSets().length).toBe(R.snapSets.all().length)
    expect(g.researchVisible(BOUNDARY_STUDIES[0])).toBe(false)
    expect(g.analysisFor(container)!.total).toBeGreaterThan(0)
    expect(g.produce.mana.gt(0)).toBe(true)
    g.simulate(3); expect(g.state.res.mana.gt(0)).toBe(true)
    const restored = new Game(importSave(exportSave(g.state)))
    expect(restored.state.flags['infinity.rank']).toBe(1)
    expect(restored.isUnlocked('prim', 'sub')).toBe(true)
    expect(restored.analysisFor(container)!.total).toBeCloseTo(g.analysisFor(container)!.total)
  })
  it('checks alternate mutual return paths and every reachable unresolved dependency', () => {
    const g = graduate(), a = g.createDesign('A', local()), b = g.createDesign('B', local())
    const an = Number(a.slice(1)), bn = Number(b.slice(1))
    let doc = addShape(local(), 'sub', { did: an, cx: -.3, cy: 0, r: .25, rot: 0 }).doc
    doc = addShape(doc, 'sub', { did: bn, cx: .3, cy: 0, r: .25, rot: 0 }).doc
    g.saveDesign(a, doc)
    g.saveDesign(b, addShape(local(), 'sub', { did: an, cx: 0, cy: 0, r: .4, rot: 0 }).doc)
    expect(proveCountable(a, g.state.designs, g.ctx()).reason).toBe('branching')
    g.saveDesign(b, local(), undefined, true)
    expect(proveCountable(a, g.state.designs, g.ctx()).reason).toBe('missing')
  })
  it('cannot promote an ordinary diagram through an inactive outside or guide-only route to a saved loop', () => {
    const g = graduate(), loop = g.createDesign('已保存回环', local()), did = Number(loop.slice(1))
    g.saveDesign(loop, addShape(local(), 'sub', { did, cx: 0, cy: 0, r: .4, rot: 0 }).doc)
    for (const id of BOUNDARY_STUDIES) g.research(id)
    const outside = g.createDesign('外部引用', addShape(emptyDoc(), 'sub', { did, cx: .9, cy: 0, r: .4, rot: 0 }).doc)
    expect(proveCountable(outside, g.state.designs, g.ctx()).valid).toBe(false)
    g.createDesign('辅助引用', addShape(emptyDoc(), 'sub', { did, cx: 0, cy: 0, r: .4, rot: 0 }, { guide: true }).doc)
    expect(g.state.flags['infinity.rank']).toBeUndefined()
    g.saveDesign(loop, g.state.designs[loop].doc)
    expect(g.state.flags['infinity.rank']).toBe(1)
  })
  it.each(['n0-before-fractal', 'n1-completed'])('imports historical %s without activating its discarded prototype fields', name => {
    const code = readFileSync(`docs/reviews/2026-10-07/n0-playthrough/${name}.txt`, 'utf8').trim()
    const original = JSON.parse(unpack('SW1.', code)), state = importSave(code)
    expect(original.infinity).toBeDefined(); expect(state).not.toHaveProperty('infinity')
    expect(state.designs).toEqual(original.designs); expect(state.album).toEqual(original.album)
    expect(state.flags['infinity.rank']).toBeUndefined()
    expect(deserialize(serialize(state))).not.toHaveProperty('infinity')
  })
})

describe('geometric inputs, continuation, limits and complete infinite families', () => {
  it('propagates input values through ordinary construction dependencies without editing the template', () => {
    const source = infinityTemplate(), instance = instantiateTemplate(source, [{ x: .2, y: .1, r: .07 }])
    expect(instance.shapes[1].p).toMatchObject({ cx: .2, cy: .1, R: .07 })
    expect(source.shapes[0].p.r).toBe(.18)
  })
  it('requires earned geometric milestones and follows the full normal research route to saved ℵ₁', () => {
    const { g, container, template } = enter(); fund(g)
    expect(g.state.flags['infinity.response']).toBe(1)
    expect(g.research('r.infinity.limit')).toBe(false)
    expect(g.research('r.infinity.transfer')).toBe(true)
    let doc = continuation(g.state.designs[template].doc, -.35)
    g.saveDesign(template, doc)
    expect(g.state.flags['infinity.feedback']).toBe(1)
    expect(g.research('r.infinity.limit')).toBe(true)
    let body = structuredClone(g.state.designs[container].doc)
    body.shapes[2].prim = 'limit'
    g.saveDesign(container, body)
    expect(g.familyConstruction(body, body.shapes[2]).limit!.x).toBeCloseTo(-.4375, 12)
    expect(g.familyConstruction(body, body.shapes[2]).problem).toBe('collapsed')
    // A stationary finite triangle alone cannot certify a family; the moving triangle must retain its size.
    doc.shapes[0].p.inputRadius = 0
    doc = resolveDoc(doc)
    g.saveDesign(template, doc)
    expect(g.state.flags['infinity.limit']).toBe(1)
    expect(g.research('r.infinity.solutions')).toBe(true)
    doc = continuation(doc, .35)
    g.saveDesign(template, doc)
    body.shapes[2].p.all = 1
    expect(g.familyConstruction(body, body.shapes[2]).rank).toBe(2)
    expect(g.state.flags['infinity.rank']).toBe(1)
    const events: number[] = []; g.bus.on('infinity:entered', e => events.push(e.rank))
    const mana = g.state.res.mana.toString()
    g.saveDesign(container, body)
    expect(g.state.flags['infinity.rank']).toBe(2)
    expect(g.analysisFor(container)!.lines.filter(l => l.active && l.rule.startsWith('st.family.')).map(l => l.rule).sort())
      .toEqual(['st.family.choices', 'st.family.continuation', 'st.family.limit'])
    const withBonuses = g.analysisFor(container)!.total
    for (const name of ['continuation', 'limit', 'choices']) g.state.rules[`st.family.${name}`] = 'unknown'
    g.invalidate()
    expect(withBonuses / g.analysisFor(container)!.total).toBeCloseTo(1.25 * 1.5 * 2, 10)
    for (const name of ['continuation', 'limit', 'choices']) g.state.rules[`st.family.${name}`] = 'mastered'
    g.invalidate()
    expect(events).toEqual([2]); expect(g.state.res.mana.eq(mana)).toBe(true)
    g.saveDesign(container, body); expect(events).toEqual([2])
    const reloaded = new Game(importSave(exportSave(g.state)))
    expect(reloaded.familyConstruction(body, body.shapes[2]).rank).toBe(2)
    expect(reloaded.state.flags['infinity.rank']).toBe(2)
  })
  it.each(['collapsed', 'duplicateChoices', 'overlappingChoices', 'outsideDomain'] as const)('refuses false family certification: %s', reason => {
    const { g, container, template } = enter(); executeTestCode(g, 'blacksheepwall')
    let doc = continuation(infinityTemplate(), -.35)
    if (reason !== 'collapsed') doc.shapes[0].p.inputRadius = 0
    doc = continuation(doc, reason === 'duplicateChoices' ? -.35 : reason === 'overlappingChoices' ? -.3 : .35)
    if (reason === 'outsideDomain') doc.shapes[0].p.r = .8
    g.saveDesign(template, resolveDoc(doc))
    const body = structuredClone(g.state.designs[container].doc); body.shapes[2].prim = 'limit'; body.shapes[2].p.all = 1
    const result = g.familyConstruction(body, body.shapes[2])
    expect(result.rank).toBe(0); expect(result.problem).toBe(reason)
    expect(Object.values(result.output).every(n => n === 0)).toBe(true)
    g.saveDesign(container, body); expect(g.state.flags['infinity.rank']).toBe(1)
  })
  it('keeps helper references correct through paste, delete and exact overlap cleanup', () => {
    let doc = continuation(infinityTemplate(), -.35)
    const copied = insertShapes(doc, doc.shapes)
    const out = copied.doc.shapes.at(-1)!
    expect(out.bind!.args.mapper).toBe(copied.doc.shapes.at(-2)!.seq)
    expect(templateMaps(copied.doc).maps).toEqual([{ x: -.35, y: 0, q: .2 }])
    doc = deleteShapes(doc, [doc.shapes.at(-2)!.id])
    expect(templateMaps(doc).problem).toBe('unsupportedOutput')
    const body = infinityContainer(4), pasted = insertShapes(body, body.shapes)
    expect(pasted.doc.shapes.at(-1)!.p).toMatchObject({ seed: 4, anchor: 5 })
    const other = addShape(body, 'sequence', { ...body.shapes[2].p, did: 9 }).doc
    expect(cleanOverlaps(other).doc.shapes).toHaveLength(4)
  })
  it('includes templates in dependency packages, revision invalidation and all presentation projections', () => {
    const { g, container, template } = enter()
    const before = g.savedAnalysisKey(container), body = g.state.designs[container].doc
    const a = g.familyConstruction(body, body.shapes[2])
    const doc = deleteShapes(g.state.designs[template].doc, ['s3'])
    g.saveDesign(template, doc)
    expect(g.savedAnalysisKey(container)).not.toBe(before)
    expect(g.familyConstruction(body, body.shapes[2]).load).toBeLessThan(a.load)
    const pack = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [container], '测试', 'design')))
    expect(pack.designs).toHaveLength(2)
    const plan = buildNestedDrawing(body.shapes, id => g.state.designs[id]?.doc)
    expect(plan.roots).toHaveLength(4)
    const selected = buildNestedDrawing(body.shapes, id => g.state.designs[id]?.doc, 7)
    expect(selected.roots).toHaveLength(1)
    expect(selected.definitions[0].doc.shapes[0].p.r).not.toBe(plan.definitions[0].doc.shapes[0].p.r)
    // Studio draws only the container internals, but helper circles belong to the complete parent document.
    const studio = buildNestedDrawing([body.shapes[2]], id => g.state.designs[id]?.doc, 7, body.shapes)
    expect(studio).toEqual(selected)
    g.saveDesign(template, doc, undefined, true)
    expect(g.designReady(container)).toBe(false)
    expect(g.familyConstruction(body, body.shapes[2]).rank).toBe(0)
  })
  it('preserves distinct programs at the same enclosing circle, independently of drawing order', () => {
    const { g, container, template } = enter(), body = g.state.designs[container].doc
    const other = g.createDesign('另一模板', infinityTemplate())
    let doc = addShape(body, 'sequence', { ...body.shapes[2].p, did: Number(other.slice(1)) }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .85 }).doc
    const expected = doc.shapes.filter(s => !s.guide).map(s => s.id).sort()
    for (const shapes of [doc.shapes, [...doc.shapes].reverse()])
      expect(buildFeatures({ ...doc, shapes }, g.ctx()).active.map(s => s.id).sort()).toEqual(expected)
    doc = addShape(doc, 'sequence', { ...body.shapes[2].p, did: Number(template.slice(1)) }).doc
    expect(buildFeatures(doc, g.ctx()).active).toHaveLength(expected.length)
  })
  it('rejects a family hidden behind ordinary child references inside its template', () => {
    const { g, container, template } = enter(), body = g.state.designs[container].doc
    const nested = g.createDesign('嵌套容器', body)
    g.saveDesign(template, addShape(infinityTemplate(), 'sub', { did: Number(nested.slice(1)), cx: 0, cy: 0, r: .4, rot: 0 }).doc)
    expect(g.familyConstruction(body, body.shapes[2]).problem).toBe('nestedFamily')
    expect(g.familyConstruction(body, body.shapes[2]).rank).toBe(0)
  })
  it('freezes a family template reached through a normal child for asynchronous thumbnail painting', () => {
    const { g, container, template } = enter()
    const root = addShape(emptyDoc(), 'sub', { did: Number(container.slice(1)), cx: 0, cy: 0, r: .8, rot: 0 }).doc
    const captured = captureNestedDocuments(root.shapes, id => g.state.designs[id]?.doc)
    const before = buildNestedDrawing(root.shapes, id => captured.get(id))
    expect(captured.has(template)).toBe(true)
    expect(before.definitions.some(d => d.key.startsWith('family/'))).toBe(true)
    g.saveDesign(template, emptyDoc())
    expect(buildNestedDrawing(root.shapes, id => captured.get(id))).toEqual(before)
  })
  it('awards internal ordinary symmetry, but cannot infer whole-family symmetry from its enclosing circle', () => {
    const { g, container } = enter(), body = g.state.designs[container].doc
    const geometry = symmetryGeometry([body.shapes[2]])
    expect(geometry.order).toBe(1); expect(geometry.axis).toBeUndefined()
    expect(geometryMatches(geometry, geometry, Math.PI)).toBe(false)
    expect(geometryMatches(geometry, geometry, 0, true)).toBe(false)
    const child = g.createDesign('容器', body)
    const parent = addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .9, rot: 0 }).doc
    expect(g.analyzeDoc(parent).symmetry.n).toBe(1)
    expect(g.familyConstruction(body, body.shapes[2]).samples.every(s => s.total > 0)).toBe(true)
    const template = infinityTemplate(); template.shapes.pop()
    const instance = instantiateTemplate(template, [{ x: 0, y: 0, r: .18 }])
    expect(g.analyzeDoc(instance).symmetry.n).toBe(3)
  })
  it('keeps representative projections balanced across every declared choice', () => {
    const inputs = familyInputs({ x: 0, y: 0, r: .1 }, [{ x: -.5, y: 0, q: .1 }, { x: 0, y: 0, q: .1 }, { x: .5, y: 0, q: .1 }], 'domain')
    expect(inputs).toHaveLength(64)
    expect(inputs.filter(p => p.x < -.4).length).toBeGreaterThanOrEqual(21)
    expect(inputs.filter(p => Math.abs(p.x) < .1).length).toBeGreaterThanOrEqual(21)
    expect(inputs.filter(p => p.x > .4).length).toBeGreaterThanOrEqual(21)
  })
})
