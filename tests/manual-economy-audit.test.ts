import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { ELEMENTS, type SigilAnalysis } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'
import { Decimal, amplify, independentProduction, physicalGenerator, productionAnalysis, fastestPlan, fastestSchedule, fireStack, circleAmp, manualWorks, installManualLey, installPlan } from '../tools/audits/manual-economy-model'
import { albumMethodShare, GRADUATION_TASKS } from '../src/content/economy/chapter6'
import { concurrences, yantraOf } from '../src/content/rules/chapter6'
import { productionBenchmark, productionConfiguration } from '../tools/simulator/benchmark'

const directory = new URL('../docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/', import.meta.url)
const read = (name: string) => gunzipSync(readFileSync(new URL(`${name}.txt.gz`, directory))).toString()
const load = (name: string) => new Game(deserialize(read(name)))
const phases = ['ward1', 'before-reforge', 'before-ward2', 'ward2', 'before-ascend', 'before-ward3', 'ward3',
  'before-ward4', 'ward4', 'before-unify', 'before-ward5', 'ward5', 'before-ward6', 'ward6-entry', 'ward6', 'final']

describe('independent hand-designed economy audit', () => {
  it('keeps pre-reset paid investment and the last delivered mana configuration independently',()=>{
    const g=load('before-unify'),configuration=productionConfiguration(g),reference=productionBenchmark(g)
    const levels={...g.state.upgrades},stars=[...g.state.stars],rate=reference.rate('mana')
    expect(rate.gt(0)).toBe(true)
    expect(g.unify().gt(0)).toBe(true)
    expect(reference.state.upgrades).toEqual(levels);expect(reference.state.stars).toEqual(stars)
    expect(reference.rate('mana').eq(rate)).toBe(true)
    g.setBlueprint({nodes:[],links:[]})
    expect(g.rate('mana').eq(0)).toBe(true)
    const fallback=productionBenchmark(g,configuration)
    expect(fallback.state.blueprint).toEqual(configuration.blueprint)
    expect(fallback.state.upgrades).not.toBe(g.state.upgrades)
    expect(fallback.state.stars).not.toBe(g.state.stars)
  })
  it.each(phases)('recomputes the untouched checkpoint %s without the flow solver', name => {
    const g = load(name), expected = g.produce, actual = independentProduction(g)
    for (const id of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const a = expected[id] ?? new Decimal(0), b = actual[id] ?? new Decimal(0)
      expect(a.sub(b).abs().div(a.abs().max(1)).toNumber(), id).toBeLessThan(1e-8)
    }
  })
  it('uses settled overlap delivery without changing quality or invoking the native flow solver', () => {
    const g = load('before-ward6'), doc = fireStack(5), before = serialize(g.state)
    const flow = vi.spyOn(g, 'flow', 'get'), geometric = g.analyzeDoc(doc), settled = productionAnalysis(g, doc)
    expect(settled.total).toBe(geometric.total)
    expect(settled.economy.total.lt(geometric.total)).toBe(true)
    expect(physicalGenerator(g, settled).fire.lt(physicalGenerator(g, geometric).fire)).toBe(true)
    expect(flow).not.toHaveBeenCalled(); expect(serialize(g.state)).toBe(before)
    flow.mockRestore()
  })
  it('charges a single amplifier budget for the sum of ordinary and aether input', () => {
    const g = new Game(), a = { T: 100, m: 4 } as SigilAnalysis
    const f = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(e === 'fire' || e === 'aether' ? 150 : 0)]))
    const out = amplify(g, f, a)
    expect(out.capacity.toNumber()).toBe(100)
    expect(out.multiplier.toNumber()).toBe(2)
    expect(out.flow.fire.toNumber()).toBe(300); expect(out.flow.aether.toNumber()).toBe(300)
    f.fire = new Decimal(10); f.aether = new Decimal(10)
    expect(amplify(g, f, a).multiplier.toNumber()).toBe(4)
    f.fire = f.aether = new Decimal(0)
    expect(amplify(g, f, a).multiplier.toNumber()).toBe(1)
  })
  it.each([0, 1])('independently delivers merged sources with separate ports %s', separate => {
    const g = load('ward3'), source = g.createDesign('merger audit source', fireStack(3))
    const amp = g.createDesign('merger audit amplifier', circleAmp(48))
    expect(g.research('r.merger')).toBe(true)
    g.setBlueprint({
      nodes: [
        { id: 'a', type: 'sigil', design: source, cfg: { combined: 1 }, x: 0, y: 0 },
        { id: 'b', type: 'sigil', design: source, cfg: { combined: 1 }, x: 0, y: 1 },
        { id: 'merge', type: 'merger', cfg: { separate }, x: 1, y: 0 },
        { id: 'amp', type: 'sigil', design: amp, x: 2, y: 0 },
        { id: 'mana', type: 'condenser', x: 3, y: 0 },
      ],
      links: [
        { id: 'a-m', from: 'a', fromPort: 'out', to: 'merge', toPort: 'in' },
        { id: 'b-m', from: 'b', fromPort: 'out', to: 'merge', toPort: 'in' },
        { id: 'm-a', from: 'merge', fromPort: separate ? 'fire' : 'out', to: 'amp', toPort: 'in' },
        { id: 'a-c', from: 'amp', fromPort: 'out', to: 'mana', toPort: 'in' },
      ],
    })
    const actual = g.produce, expected = independentProduction(g)
    expect(actual.mana.gt(0)).toBe(true)
    for (const id of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      const a = actual[id] ?? new Decimal(0), b = expected[id] ?? new Decimal(0)
      expect(a.sub(b).abs().div(a.abs().max(1)).toNumber(), id).toBeLessThan(1e-8)
    }
  })
  it('reuses fixed-benchmark imports within one evaluation and invalidates edited children',()=>{
    const g=load('before-ward4'), child=g.createDesign('benchmark child',fireStack(2)),did=Number(child.slice(1))
    const ctx=g.trialCtx({capacity:80} as Parameters<Game['trialCtx']>[0])
    const first=ctx.sub!(did)
    expect(first).not.toBeNull();expect(ctx.sub!(did)).toBe(first)
    const output=first!.output.fire
    g.saveDesign(child,fireStack(4))
    const changed=g.trialCtx({capacity:80} as Parameters<Game['trialCtx']>[0]).sub!(did)!
    expect(changed.output.fire).toBeGreaterThan(output)
  })
  it('balances two prices by independent income times rather than comparing currencies', () => {
    const g = load('before-reforge'), main = productionAnalysis(g, fireStack(3)), f = physicalGenerator(g, main)
    const plan = fastestPlan(g, main, undefined, [], { mana: new Decimal(1000), insight: new Decimal(500) }, false, 1)
    const full = Object.values(f).reduce((s, x) => s.add(x), new Decimal(0)).mul(g.slotsMax())
    const M = full.mul(g.stats.getD('condense.mul'))
    const kinds = Object.values(f).filter(x=>x.gt(1e-9)).length
    const I = full.mul(BAL.altar.ratio * (1 + BAL.altar.perKind * (kinds - 1))).mul(g.stats.getD('insight.mul'))
    const expected = new Decimal(1000).div(M).add(new Decimal(500).div(I)).toNumber()
    expect(plan.seconds).toBeCloseTo(expected, 10)
    expect(1000 / plan.rates.mana.toNumber()).toBeCloseTo(500 / plan.rates.insight.toNumber(), 10)
  })
  it('uses a circle count at the effective capacity peak, not an unbounded exponential', () => {
    const g = load('before-ward3'), C = Math.floor(g.ctx().capacity)
    const [below, at, over] = [C - 1, C, C + 1].map(n => g.analyzeDoc(circleAmp(n)))
    expect(at.m).toBeGreaterThan(below.m); expect(at.m).toBeGreaterThan(over.m)
    expect(at.load).toBe(C); expect(over.eta).toBeLessThan(1)
  })
  it('includes time-sharing the complete amplifier budget when two resources compete',()=>{
    const g=load('ward6-entry'), main=productionAnalysis(g,fireStack(5)), ether=productionAnalysis(g,g.state.designs['el-aether'].doc,'el-aether')
    // This scheduling fixture assumes every occupied stage was learned with
    // full gain. New facility rewards may expand slots beyond that old budget.
    g.state.flags['legacy.ampChain']=g.slotsMax()-1
    g.state.flags['legacy.ampFullDepth']=g.slotsMax()-1;g.invalidate()
    const getD=g.stats.getD.bind(g.stats)
    g.stats.getD=id=>id==='ampT.mul'?new Decimal('1e1000000'):getD(id)
    const amps=[{name:'32 circles',a:g.analyzeDoc(circleAmp(32,24))}]
    const cost={insight:new Decimal('1e300'),aether:new Decimal('1e300')}
    g.state.res.insight=new Decimal(0);g.state.res.aether=new Decimal(0)
    const joint=fastestPlan(g,main,ether,amps,cost,true,1), sharing=fastestSchedule(g,main,ether,amps,cost)!
    expect(sharing.eta.lt(joint.eta.div(10))).toBe(true)
    expect(sharing.phases.map(p=>p.currency).sort()).toEqual(['aether','insight'])
    expect(sharing.phases.every(p=>p.plan.main+p.plan.aether+p.plan.mainAmps+p.plan.aetherAmps===g.slotsMax())).toBe(true)
  })
  it('can devote every slot to aether once the insight stock covers the target', () => {
    const g = load('ward6-entry'), main = productionAnalysis(g, fireStack(5))
    g.state.flags['legacy.ampChain']=g.slotsMax()-1
    g.state.flags['legacy.ampFullDepth']=g.slotsMax()-1;g.invalidate()
    const ether = productionAnalysis(g, g.state.designs['el-aether'].doc, 'el-aether'), amp = g.analyzeDoc(circleAmp(32, 24))
    const p = fastestPlan(g, main, ether, [{ name: '32 circles', a: amp }], {
      insight: new Decimal('1e200'), aether: new Decimal('1e82'),
    }, true)
    expect(p.p.main).toBe(0); expect(p.p.aether).toBe(1)
    expect(p.p.aetherAmps).toBe(g.slotsMax() - 1)
  })
  it('checks seven distinct hand-built methods, including actual triple intersections', () => {
    const g = load('ward6-entry'); expect(g.research('r.itri')).toBe(true)
    const works = manualWorks(g)
    for (let pass = 0; pass < 3; pass++) for (const w of works) g.notice(g.analyzeDoc(w.doc))
    for (const id of ['r.d.concur', 'r.d.coaxis']) {
      const level = g.researchLevel(id), price = g.researchCost(id), wallets = { ...g.state.res }
      expect(g.research(id)).toBe(true)
      expect(g.researchLevel(id)).toBe(level + 1)
      for (const [currency, cost] of Object.entries(price)) expect(g.state.res[currency].eq(wallets[currency].sub(cost))).toBe(true)
    }
    // Geometry acceptance uses a fully refined fixture. The archived entry
    // no longer earns every refinement automatically by repeating notice().
    for (const id of ['r.d.concur', 'r.d.coaxis']) g.state.researchLv[id] = R.research.must(id).levels!
    g.invalidate('stats')
    for (const [slot, w] of works.entries()) {
      const a = g.analyzeDoc(w.doc), P = a.ins?.raw.total ?? a.total
      expect(P, w.name).toBeGreaterThanOrEqual(BAL.ch6.album.graduationP[slot])
      expect(albumMethodShare(a, GRADUATION_TASKS[slot].rules), w.name).toBeGreaterThanOrEqual(.15)
      expect(w.doc.shapes.every(s=>g.isUnlocked('prim',s.prim))).toBe(true)
    }
    const a = g.analyzeDoc(works[6].doc)
    expect(concurrences(a.features).points.length).toBeGreaterThanOrEqual(18)
    expect(yantraOf(a.features)?.length).toBe(9)
  })
  it('uses existing physical facilities without injecting free routing supports', () => {
    const g = load('before-ward6'), previous = JSON.stringify(g.state.upgrades)
    const nodes = JSON.stringify(g.state.blueprint.nodes), points = g.leyPoints().length
    const ley = installManualLey(g)!
    expect(ley.model.points).toHaveLength(points)
    expect(JSON.stringify(g.state.blueprint.nodes)).toBe(nodes)
    expect(JSON.stringify(g.state.upgrades)).toBe(previous)
    expect(new Set(g.state.blueprint.nodes.map(n=>n.id)).size).toBe(g.state.blueprint.nodes.length)
  })
  it.each([0, 1])('ranks and predicts chains with the actually installed ley and lens %s', lens => {
    const g = load('before-ward6')
    g.state.upgrades['rw.lens'] = lens; g.invalidate()
    const main = g.createDesign('ley audit source', fireStack(5)), amp = g.createDesign('ley audit amplifier', circleAmp(32, 24))
    installPlan(g, main, undefined, undefined, { main: 1, aether: 0, mainAmps: 0, aetherAmps: 0, share: 0, amp: 'none' })
    const ley = installManualLey(g)!.mul.maingen0
    expect(ley).toBe(1) // one actual source has no three-point incidence
    const levels = { ...g.state.upgrades }, currencies = Object.fromEntries(Object.entries(g.state.res).map(([id, value]) => [id, value.toString()]))
    const p = fastestPlan(g, productionAnalysis(g, g.state.designs[main].doc, main), undefined,
      [{ name: 'actual amp', a: g.analyzeDoc(g.state.designs[amp].doc) }], { mana: new Decimal('1e300') }, false, 1, ley)
    installPlan(g, main, undefined, p.p.amp === '无放大器' ? undefined : amp, p.p)
    // Preserve the evaluated source-only layout; newly added amplifiers must
    // not secretly grant a better configuration during the prediction check.
    const installed = g.ley()
    expect(installed.mul.maingen0).toBeCloseTo(ley, 12)
    const actual = g.rate('mana')
    expect(actual.gt(0)).toBe(true)
    expect(p.rates.mana.sub(actual).abs().div(actual).toNumber()).toBeLessThan(1e-8)
    const schedule = fastestSchedule(g, productionAnalysis(g, g.state.designs[main].doc, main), undefined,
      [{ name: 'actual amp', a: g.analyzeDoc(g.state.designs[amp].doc) }], { mana: g.state.res.mana.add('1e300') }, ley)!
    expect(schedule.phases[0].plan).toEqual(p.p)
    expect(schedule.phases[0].rates.mana.eq(p.rates.mana)).toBe(true)
    expect(g.state.upgrades).toEqual(levels)
    expect(Object.fromEntries(Object.entries(g.state.res).map(([id, value]) => [id, value.toString()]))).toEqual(currencies)
  })
  it('preserves the actual simulation chapter VI entry instead of the UI seed', () => {
    const data = read('ward6-entry'), g = load('ward6-entry')
    expect(createHash('sha256').update(data).digest('hex')).toBe('0e024fb5c44489469c80857d2cce66c3bcc24b9e59edfef43100aa8704949dc2')
    expect(g.state.life.playTime / 3600).toBe(129.2)
    expect(g.state.album).toHaveLength(0)
  })
})
