import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R, defineNodeType } from '../src/core/registry'
import { zeroFlow, compact } from '../src/core/graph/types'
import { analyzeProcessing } from '../src/core/ink/processing'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { paintInterval } from '../src/core/ink/pigment'
import { regionGeometry, REGION_LIMITS } from '../src/core/geometry/regions'
import { regionColorBonus } from '../src/core/ink/region-color'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { settleEconomy } from '../src/core/sigil/economy'
import { queueInk } from '../src/core/ink/production'
import { serialize, deserialize } from '../src/core/save/save'
import { coat, processingExamples, route } from './fixtures/processingExamples'
import { processingShowcase } from './fixtures/processingShowcase'
import { processingRoutes } from './fixtures/processingRoutes'

defineNodeType({ id: 'test-processing-feed', nameKey: 'node.sigil', descKey: 'node.sigil.desc', icon: 'sigil', usesSlot: false, unlock: null,
  ports: () => [{ id: 'out', dir: 'out' }], solve: (node, _input, env) => ({
    out: { out: { ...zeroFlow(), [node.cfg?.steam ? 'steam' : 'fire']: compact(Decimal.pow(10, node.cfg?.exponent ?? 273).div(env.unit)) } }, produce: {}, info: {},
  }) })
function setup() {
  const g = new Game()
  g.state.flags['ink.0'] = 1
  g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 100, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  g.state.research = R.research.all().filter(r => !r.disabled && (r.branch !== 'ink' || ['r.ink.foundation', 'r.ink.fire', 'r.ink.water', 'r.ink.mixer', 'r.ink.processing'].includes(r.id))).map(r => r.id)
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  for (const id of ['ink.raw', 'ink.fire', 'ink.water', 'ink.steam']) g.state.res[id] = new Decimal(10000)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  return g
}
function device(g: Game, mixer = false) {
  const id = g.addNode(mixer ? 'ink-mixer' : 'ink-dyer', 0, 0)!, feed = g.addNode('test-processing-feed', 0, 0)!
  g.setNodeCfg(id, { color: mixer ? 4 : 0, auto: 1 }); g.setNodeCfg(feed, { steam: mixer ? 1 : 0 })
  expect(g.connect(feed, 'out', id, 'in')).toBeTruthy()
  return id
}
const close = (a: Decimal, b: Decimal) => expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-8)
const ctx = defaultContext({ capacity: 128, precision: .00001, symCap: 20, junctionCap: 20,
  ink: { coverage: .1, power: 1, similar: true, opposite: true, geometry: true } })
const inspect = (doc: SigilDoc) => regionGeometry(analyze(doc, ctx, { namedFilter: () => false }).features)
describe('common region geometry, pigment and actual processing', () => {
  it('opens distinct processing operations through research and preserves amplifier rewards', () => {
    const g=setup(), doc=processingRoutes()['route-flower-center'].doc
    const first=analyzeProcessing(doc,'fire',g.ctx())
    expect(first.stage).toBe(1); expect(first.roles.harmony).toBe(0); expect(first.roles.coordination).toBe(0)
    g.state.research.push('r.ink.domains'); g.invalidate()
    const second=analyzeProcessing(doc,'fire',g.ctx())
    expect(second.roles.harmony).toBeGreaterThan(0); expect(second.roles.coordination).toBe(0)
    g.state.research.push('r.ink.coordination'); g.invalidate()
    const third=analyzeProcessing(doc,'fire',g.ctx())
    expect(third.yield).toBeGreaterThan(second.yield); expect(third.roles.coordination).toBeGreaterThan(0)
    const amp=processingExamples().parallel
    expect(analyze(amp,{...ctx,ink:{...ctx.ink!,processingStage:1}}).m).toBe(analyze(amp,{...ctx,ink:{...ctx.ink!,processingStage:3}}).m)
    const restored=new Game(deserialize(serialize(g.state)))
    expect(analyzeProcessing(doc,'fire',restored.ctx()).yield).toBeCloseTo(third.yield,10)
  })
  it('rewards proportions and cooperating bounded faces instead of repeated overlapping area', () => {
    const docs=processingRoutes(), full=(key:string)=>analyzeProcessing(docs[key].doc,docs[key].recipe,ctx)
    expect(full('route-ring-balanced').yield).toBeGreaterThan(full('route-ring-thin').yield)
    expect(full('route-flower-center').yield).toBeGreaterThan(full('show-collapse').yield)
    expect(full('route-star').yield).toBeGreaterThan(full('route-star-start').yield)
    expect(full('route-star').relations.some(r=>r.kind==='rotation')).toBe(true)
    const shows=processingShowcase(), regular=analyzeProcessing(shows['show-flower'].doc,'fire',ctx), skew=analyzeProcessing(shows['show-flower-skew'].doc,'fire',ctx)
    expect(skew.yield).toBeGreaterThan(regular.yield*.65)
    expect(skew.roles.harmony).toBeGreaterThan(0)
    const noColor=analyzeProcessing(processingShowcase(0)['show-flower'].doc,'fire',ctx)
    expect(regular.yield).toBeGreaterThan(noColor.yield)
  })
  it('retains each drawing material bill when different devices share scarce raw ink', () => {
    const g=setup(); g.state.research.push('r.ink.domains','r.ink.coordination'); g.invalidate()
    const a=device(g), b=device(g), docs=processingRoutes()
    g.setInkProcessingDesign(a,g.createDesign('双环',docs['route-ring-balanced'].doc))
    g.setInkProcessingDesign(b,g.createDesign('星印',docs['route-star'].doc))
    g.state.res['ink.raw']=new Decimal(.03)
    const p=g.productionFor(60), sa=p.devices.get(a)!, sb=p.devices.get(b)!
    close(sa.rate.div(sa.processingYield!).add(sb.rate.div(sb.processingYield!)).mul(60),new Decimal(.03))
    const output=g.state.res['ink.fire'], copy=new Game(deserialize(serialize(g.state)))
    g.simulate(60); copy.state.blueprint.nodes.reverse(); copy.invalidate(); copy.simulate(60)
    close(g.state.res['ink.fire'].sub(output),sa.rate.add(sb.rate).mul(60))
    close(g.state.res['ink.fire'],copy.state.res['ink.fire']); expect(g.state.res['ink.raw'].eq(0)).toBe(true)
  })
  it('caps finite orders before distributing materials to another active device', () => {
    const g=setup(), finite=device(g), auto=device(g)
    queueInk(g,finite,.001); g.state.res['ink.raw']=new Decimal(.1)
    const p=g.productionFor(60)
    close(p.devices.get(finite)!.rate.div(p.devices.get(auto)!.rate),new Decimal(.001/60).div(p.devices.get(auto)!.capacity))
    close(p.devices.get(auto)!.rate.add(p.devices.get(finite)!.rate).mul(60),new Decimal(.1))
    g.simulate(60); expect(g.state.blueprint.nodes.find(n=>n.id===finite)!.cfg!.queued).toBe(0)
  })
  it('uses exact bounded area and distinguishes full outlines from partitioned faces', () => {
    const docs = processingExamples(), ring = analyzeProcessing(docs.winding, 'fire', ctx), cut = analyzeProcessing(docs.shortcut, 'fire', ctx)
    expect(ring.area).toBeCloseTo(Math.PI * .88 ** 2, 10)
    expect(cut.area).toBeCloseTo(ring.area, 10)
    expect(ring.geometry.regions).toHaveLength(2)
    expect(ring.relations.some(r => r.kind === 'annulus')).toBe(true)
    expect(cut.relations.some(r => r.kind === 'annulus')).toBe(false)
    expect(cut.relations.some(r => r.kind === 'shared')).toBe(true)
    const dangling = route(docs.winding, [[.88,0],[.72,0]])
    expect(inspect(dangling).relations.some(r => r.kind === 'annulus')).toBe(true)
    const tri = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
    const divided = route(tri, [[-.8, 0], [.8, 0]])
    expect(analyze(divided, ctx).cores.length).toBe(analyze(tri, ctx).cores.length)
    expect(inspect(divided).area).toBeCloseTo(inspect(tri).area, 10)
  })
  it('keeps physical geometry and paint unchanged by duplicate, reversed or split strokes', () => {
    const doc = processingExamples().winding, baseline = analyzeProcessing(doc, 'fire', ctx)
    expect(analyzeProcessing({ ...doc, shapes: [...doc.shapes].reverse() }, 'fire', ctx).factor).toBeCloseTo(baseline.factor, 8)
    const half = { ...doc, shapes: doc.shapes.map(s => ({ ...s, ink: s.ink?.map(b => ({ ...b, amounts: { fire: b.amounts.fire! / 2 } })) })) }
    const duplicate = { ...half, shapes: [...half.shapes, ...half.shapes.map((s, i) => ({ ...s, id: `copy${i}`, seq: i + 50 }))] }
    expect(analyzeProcessing(duplicate, 'fire', ctx).factor).toBeCloseTo(baseline.factor, 8)
    const square = route(emptyDoc(), [[-.6,-.6],[.6,-.6],[.6,.6],[-.6,.6],[-.6,-.6]])
    const split = route(emptyDoc(), [[-.6,-.6],[0,-.6],[.6,-.6],[.6,0],[.6,.6],[0,.6],[-.6,.6],[-.6,0],[-.6,-.6]])
    expect(analyzeProcessing(coat(split, 100), 'fire', ctx).factor).toBeCloseTo(analyzeProcessing(coat(square, 100), 'fire', ctx).factor, 7)
    const repeated = route(square, [[.6,-.6],[-.6,-.6]])
    expect(inspect(repeated).area).toBeCloseTo(1.44, 10)
  })
  it('gives finite unpainted capacity, preserves tiny bands and penalizes area and load', () => {
    const docs = processingExamples(), bare = analyzeProcessing(docs.unpainted, 'fire', ctx), painted = analyzeProcessing(docs.direct, 'fire', ctx)
    expect(bare.factor).toBeGreaterThan(0); expect(painted.factor).toBeGreaterThan(bare.factor)
    expect(analyzeProcessing(emptyDoc(), 'fire', ctx).warning).toBe('empty')
    expect(analyzeProcessing(route(emptyDoc(), [[-.8,0],[.8,0]]), 'fire', ctx).factor).toBe(0)
    const thin = addShape(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc, 'circle', { cx: 0, cy: 0, r: .79999 }).doc
    expect(inspect(thin).area).toBeCloseTo(Math.PI * .64, 10)
    expect(inspect(thin).relations.find(r => r.kind === 'annulus')?.strength ?? 0).toBeLessThan(.001)
    const tiny = coat(addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .008 }).doc, 10000)
    expect(analyzeProcessing(tiny, 'fire', ctx).factor).toBeLessThan(.001)
    const overloaded = analyzeProcessing(docs.parallel, 'fire', { ...ctx, capacity: .1 })
    expect(overloaded.eta).toBeLessThan(.1); expect(overloaded.factor).toBeLessThan(analyzeProcessing(docs.parallel, 'fire', ctx).factor)
  })
  it('recognizes real closed tangency and rotational groups without graph-cycle inventions', () => {
    const docs = processingExamples(), closed = inspect(docs.closed)
    expect(closed.relations.filter(r => r.kind === 'tangent' && r.closed)).toHaveLength(1)
    expect(closed.regions).toHaveLength(4)
    const gap = { ...docs.closed, shapes: docs.closed.shapes.map(s => ({ ...s, p: { ...s.p, r: s.p.r * .999 } })) }
    expect(inspect(gap).relations.some(r => r.kind === 'tangent')).toBe(false)
    const crossed = { ...docs.closed, shapes: docs.closed.shapes.map(s => ({ ...s, p: { ...s.p, r: s.p.r * 1.01 } })) }
    expect(inspect(crossed).relations.some(r => r.kind === 'tangent')).toBe(false)
    expect(inspect(docs.parallel).relations.some(r => r.kind === 'rotation' && r.outlines.length === 6)).toBe(true)
    expect(inspect(docs.parallel).relations.some(r => r.kind === 'opposition')).toBe(true)
    let internal = addShape(emptyDoc(), 'circle', {cx:0,cy:0,r:.7}).doc
    internal = addShape(internal,'circle',{cx:-.4,cy:0,r:.3}).doc
    const contact = inspect(internal).relations.find(r => r.kind === 'tangent')!.contact!
    expect(contact.x).toBeCloseTo(-.7,10)
    expect(contact.y).toBeCloseTo(0,10)
  })
  it('shares new geometry and RGB color rules with generators and amplifiers behind one study', () => {
    const docs = processingExamples(), before = { ...ctx, ink: { ...ctx.ink!, geometry: false } }
    const gen = analyze(docs.generator, ctx), previousGen = analyze(docs.generator, before)
    expect(gen.cores.length).toBe(previousGen.cores.length); expect(gen.total).toBeGreaterThan(previousGen.total)
    const amp = analyze(docs.parallel, ctx), previousAmp = analyze(docs.parallel, before)
    expect(amp.kind).toBe('amplifier'); expect(amp.m).toBeGreaterThan(previousAmp.m)
    expect(gen.lines.some(l => l.rule === 'st.region.enclosure' && l.active)).toBe(true)
    expect(amp.lines.some(l => l.rule === 'st.region.rotation' && l.ampMul! > 1)).toBe(true)
    const actualGen = settleEconomy(gen, ctx).economy
    expect(actualGen.total.gt(gen.total)).toBe(true)
    const actualAmp = settleEconomy(amp, ctx).economy
    expect(actualAmp.amplifierInk!.gain.fire).toBeGreaterThan(actualAmp.amplifierInk!.gain.water)
    expect(Object.values(actualAmp.output).every(v => v.eq(0))).toBe(true)
  })
  it('checks internal ink as part of correspondence and accepts a proved reflection axis', () => {
    const base = processingExamples().parallel, petals = base.shapes.slice(2)
    let decorated = base
    for (const p of petals) decorated = addShape(decorated, 'circle', { cx: p.p.cx, cy: p.p.cy, r: .075 }).doc
    const ids = new Set(petals.map(p => p.id)), group = (d: SigilDoc) => inspect(d).relations.some(r => r.kind === 'rotation' && r.outlines.length === 6 && r.outlines.every(id => ids.has(id)))
    expect(group(decorated)).toBe(true)
    expect(group({ ...decorated, shapes: decorated.shapes.slice(0, -1) })).toBe(false)
    let mirrored = addShape(emptyDoc(), 'circle', { cx: -.35, cy: .2, r: .2 }).doc
    mirrored = addShape(mirrored, 'circle', { cx: .35, cy: .2, r: .2 }).doc
    expect(inspect(mirrored).relations.find(r => r.kind === 'opposition')?.mapping?.mirror).toBe(true)
  })
  it('preserves colored rotation profiles under drawing order and limits lower-order coloring', () => {
    const doc = processingExamples().parallel
    const stripes = { ...doc, shapes: doc.shapes.map((s, i) => i < 2 ? s : paintInterval({ ...s, ink: undefined }, 0, 1, { [i % 2 ? 'water' : 'fire']: 30 })) }
    const reordered = { ...stripes, shapes: [...stripes.shapes].reverse() }
    expect(inspect(stripes).relations.some(r => r.kind === 'annulus')).toBe(false)
    expect(analyze(stripes, ctx).symmetry.n).toBe(6)
    expect(analyzeProcessing(reordered, 'fire', ctx).factor).toBeCloseTo(analyzeProcessing(stripes, 'fire', ctx).factor, 8)
    expect(regionColorBonus(inspect(reordered), 'fire', ctx.ink!).phase).toBeCloseTo(regionColorBonus(inspect(stripes), 'fire', ctx.ink!).phase, 8)
    const same = { ...stripes, shapes: stripes.shapes.map((s,i) => i < 2 ? s : paintInterval({ ...s, ink: undefined },0,1,{fire:30})) }
    const rotationPhase = (d: SigilDoc) => { const g = inspect(d); return regionColorBonus(g,'fire',ctx.ink!,[],g.relations.filter(r => r.kind === 'rotation')).phase }
    expect(rotationPhase(stripes)).toBeLessThan(rotationPhase(same))
    const newIds = { ...reordered, shapes: reordered.shapes.map((s,i) => ({ ...s, id: `redrawn${i}`, seq: i })) }
    expect(analyzeProcessing(newIds,'fire',ctx).factor).toBeCloseTo(analyzeProcessing(stripes,'fire',ctx).factor,8)
  })
  it('keeps spatial coloring, weak-side limits and actual common-edge mixing', () => {
    const docs = processingExamples(), g = inspect(docs.mixer)
    expect(regionColorBonus(g, 'steam', ctx.ink!).harmony).toBeGreaterThan(regionColorBonus(inspect(docs.separate), 'steam', ctx.ink!).harmony)
    expect(analyzeProcessing(docs.mixer, 'steam', ctx).factor).toBeGreaterThan(analyzeProcessing(docs.separate, 'steam', ctx).factor)
    const ring = docs.winding
    const uniform = { ...ring, shapes: ring.shapes.map(s => paintInterval({ ...s, ink: undefined }, 0, 1, { fire: 25, water: 25 })) }
    const stripes = { ...ring, shapes: ring.shapes.map((s, i) => paintInterval(paintInterval({ ...s, ink: undefined }, 0, .5, { [i ? 'water' : 'fire']: 25 }), .5, 1, { [i ? 'fire' : 'water']: 25 })) }
    expect(regionColorBonus(inspect(uniform), 'steam', ctx.ink!).phase).toBeGreaterThan(regionColorBonus(inspect(stripes), 'steam', ctx.ink!).phase)
    expect(analyze(stripes, ctx).symmetry.n).toBe(analyze(uniform, ctx).symmetry.n)
    const point = { ...docs.unpainted, shapes: docs.unpainted.shapes.map(s => paintInterval(s, 0, .0001, { fire: 10000 })) }
    expect(analyzeProcessing(point, 'fire', ctx).color).toBeLessThan(1.001)
  })
  it('excludes guides and references and refuses budget overruns without partial effects', () => {
    const doc = processingExamples().direct, guide = { ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }
    expect(analyzeProcessing(guide, 'fire', ctx).factor).toBe(0)
    const ref = addShape(doc, 'sub', { cx:0, cy:0, r:.5, did:1, rot:0 }).doc
    expect(analyzeProcessing(ref, 'fire', ctx).factor).toBeCloseTo(analyzeProcessing(doc, 'fire', ctx).factor, 10)
    let large = emptyDoc()
    for (let i = 0; i <= REGION_LIMITS.paths; i++) large = route(large, [[-.4, .2 + i * .0002], [.4, .2 + i * .0002]])
    const limited = analyzeProcessing(large, 'fire', ctx)
    expect(limited.warning).toBe('limit'); expect(limited.factor).toBe(0)
  })
  it('pays for drawings once, uses RGB color, persists assignment and restores built-in processing', () => {
    const g = setup(), id = device(g), before = g.state.res['ink.fire'], doc = processingExamples().parallel
    const preview = analyzeProcessing(doc, 'fire', g.ctx()), design = g.createDesign('加工阵', doc)
    close(g.state.res['ink.fire'], before.sub(100))
    const builtin = g.productionFor().devices.get(id)!.capacity
    expect(g.setInkProcessingDesign(id, design)).toBe(true)
    close(g.productionFor().devices.get(id)!.capacity, builtin.mul(preview.factor))
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.blueprint.nodes.find(n => n.id === id)!.design).toBe(design)
    for (const rule of Object.keys(g.state.rules).filter(id => id.startsWith('st.region.'))) delete g.state.rules[rule]
    const legacy = new Game(deserialize(serialize(g.state)))
    expect(R.rules.all().filter(r => r.research === 'r.ink.processing').every(r => legacy.state.rules[r.id] === 'mastered')).toBe(true)
    close(restored.rate('ink.fire'), g.rate('ink.fire'))
    expect(g.setInkProcessingDesign(id, 'missing')).toBe(false)
    expect(g.setInkProcessingDesign(id)).toBe(true)
    close(g.productionFor().devices.get(id)!.capacity, builtin)
    const premix = coat(processingExamples().unpainted, 20, 'steam')
    const overlay = { ...premix, shapes: premix.shapes.map(s => ({ ...s, ink: s.ink!.map(b => ({ ...b, amounts: { fire: 10, water: 10 } })) })) }
    expect(analyzeProcessing(overlay, 'fire').factor).toBeCloseTo(analyzeProcessing(premix, 'fire').factor, 10)
  })
  it('gates assignments, suspends unresolved drawings and preserves devices when a drawing is deleted', () => {
    const g = setup(), id = device(g), doc = processingExamples().parallel, design = g.createDesign('加工阵', doc)
    g.state.research = g.state.research.filter(r => r !== 'r.ink.processing'); g.invalidate()
    expect(g.setInkProcessingDesign(id, design)).toBe(false)
    g.state.research.push('r.ink.processing'); g.invalidate()
    const builtin = g.rate('ink.fire')
    const held = g.createDesign('未解算加工阵', doc, undefined, true)
    expect(g.setInkProcessingDesign(id, held)).toBe(false)
    expect(g.setInkProcessingDesign(id, design)).toBe(true)
    g.state.designs[design].unresolved = true; g.invalidate()
    expect(g.rate('ink.fire').eq(0)).toBe(true)
    expect(g.productionFor().devices.get(id)!.limitedBy).toBe('processing')
    delete g.state.designs[design].unresolved; g.invalidate()
    expect(g.deleteDesign(design)).toBe(true)
    expect(g.state.blueprint.nodes.find(n => n.id === id)).toBeDefined()
    expect(g.state.blueprint.nodes.find(n => n.id === id)!.design).toBeUndefined()
    close(g.rate('ink.fire'), builtin)
  })
  it('preserves shared compression when one supply is split into repeated devices', () => {
    const a = setup(), b = setup(), designA = a.createDesign('加工阵', processingExamples().parallel), designB = b.createDesign('加工阵', processingExamples().parallel)
    const single = device(a); a.setInkProcessingDesign(single, designA)
    const split = b.addNode('splitter', 0, 0)!, feed = b.addNode('test-processing-feed', 0, 0)!
    b.connect(feed, 'out', split, 'in')
    for (const port of ['o1', 'o2']) {
      const id = b.addNode('ink-dyer', 0, 0)!
      b.setNodeCfg(id, { color: 0, auto: 1 }); b.setInkProcessingDesign(id, designB); b.connect(split, port, id, 'in')
    }
    close(a.rate('ink.fire'), b.rate('ink.fire'))
    a.simulate(60); b.simulate(60); close(a.state.res['ink.fire'], b.state.res['ink.fire'])
  })
  it('keeps finite orders, recipe material bills, element limits and offline depletion identical', () => {
    const g = setup(), mixer = device(g, true), design = g.createDesign('汽墨加工阵', processingExamples().mixer)
    g.setInkProcessingDesign(mixer, design)
    expect(queueInk(g, mixer, 2)).toBe(true)
    g.state.res['ink.fire'] = new Decimal(1); g.state.res['ink.water'] = new Decimal(1); g.state.res['ink.steam'] = new Decimal(0)
    const online = new Game(deserialize(serialize(g.state))), offline = new Game(deserialize(serialize(g.state)))
    for (let i = 0; i < 1000; i++) online.simulate(1)
    offline.simulate(1000)
    for (const id of ['ink.fire', 'ink.water', 'ink.steam', 'steam']) close(online.state.res[id], offline.state.res[id])
    expect(offline.state.res['ink.steam'].toNumber()).toBeCloseTo(2, 8)
    expect(offline.state.blueprint.nodes.find(n => n.id === mixer)!.cfg!.queued).toBe(0)
    const tiny = setup(), tinyDevice = device(tiny), tinyFeed = tiny.state.blueprint.nodes.find(n => n.type === 'test-processing-feed')!
    tiny.setNodeCfg(tinyFeed.id, { exponent: -12 }); tiny.setInkProcessingDesign(tinyDevice, tiny.createDesign('加工阵', processingExamples().parallel))
    expect(tiny.rate('ink.fire').lte('1e-12')).toBe(true)
    expect(tiny.rate('fire').gte(0)).toBe(true)
    const depleted = setup(), d = device(depleted), raw = new Decimal(.05)
    depleted.setInkProcessingDesign(d, depleted.createDesign('加工阵', processingExamples().parallel)); depleted.state.res['ink.raw'] = raw
    const output = depleted.state.res['ink.fire']; depleted.simulate(60)
    const materialYield = analyzeProcessing(processingExamples().parallel, 'fire', depleted.ctx()).yield
    close(depleted.state.res['ink.fire'].sub(output), raw.mul(materialYield)); expect(depleted.state.res['ink.raw'].eq(0)).toBe(true)
    expect(depleted.state.res.fire.gt('5e274')).toBe(true)
  })
})
