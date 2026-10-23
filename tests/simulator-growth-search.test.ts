import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { growthBlueprint, growthPolicy, growthSource, nextGrowthResearch, searchGrowthPlan } from '../tools/simulator/growth-search'
import { STRATEGIES } from '../tools/simulator/strategy'
import { GROWTH_BUILDERS, budgetGrowthSearch, circleAmp, fireStack, roseChambers } from '../tools/simulator/growth-designs'
import { independentProduction } from '../tools/audits/manual-economy-model'
import { claimableAlbumReward, runSim } from '../tools/simulator/sim'
import { clearGeometryCache, memoizedInterstices } from '../tools/simulator/geometry-cache'
import { findInterstices } from '../src/content/rules/chapter2'
import { analyzeLey } from '../src/core/ley/ley'

const load = (name: string) => new Game(deserialize(gunzipSync(readFileSync(`docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints/${name}.txt.gz`)).toString()))

describe('goal-directed growth search', () => {
  it('constructs a missing elemental supply instead of postponing basic drawing research to chapter II', () => {
    const g = new Game()
    g.state.research.push('r.square', 'r.splitter', 'r.amplifier', 'r.course.1.1')
    g.state.researchLv['r.course.1.1'] = 1
    g.state.rules['core.square'] = 'mastered'
    g.state.flags.altar = 1; g.state.upgrades['u.slots'] = 2; g.invalidate()
    g.createDesign('sim', fireStack(2))
    const square = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: 1, rot: Math.PI / 4 }).doc
    const earth = g.createDesign('audit resource source earth', square)
    expect(g.researchReady('r.hex')).toBe(true)
    expect(g.productionShape(earth)!.output.earth).toBeGreaterThan(0)
    expect(g.rate('earth').eq(0)).toBe(true)
    expect(nextGrowthResearch(g)?.id).toBe('r.hex')
    const paid = JSON.stringify(g.state.upgrades), stocks = JSON.stringify(g.state.res)
    growthPolicy(STRATEGIES.skilled)(g)
    expect(g.state.blueprint.nodes.some(n => n.design === earth)).toBe(true)
    expect(g.rate('earth').gt(0)).toBe(true)
    expect(g.rate('insight').gt(0)).toBe(true)
    expect(JSON.stringify(g.state.upgrades)).toBe(paid)
    expect(JSON.stringify(g.state.res)).toBe(stocks)
  })
  it('writes the winning inscription even when the resumed main geometry is unchanged', () => {
    const configured = (start: string) => {
      let result: Game | undefined
      const stop = new Error('configuration captured before purchases')
      try {
        runSim({ start, dt: .5, decideEvery: .5, maxHours: .5 / 3600, expert: true,
          strategy: STRATEGIES.skilled, builders: GROWTH_BUILDERS,
          onConfigure: g => { result = g; throw stop } })
      } catch (error) { if (error !== stop) throw error }
      return result!
    }
    const first = configured(serialize(load('before-ward4').state))
    const main = Object.values(first.state.designs).find(d => d.name === 'sim')!
    expect(main.doc.ins?.text.trim().length).toBeGreaterThan(0)
    const expected = main.doc.ins
    first.saveDesign(main.id, { ...main.doc, ins: undefined })
    const next = configured(serialize(first.state))
    expect(next.state.designs[main.id].doc.shapes).toEqual(main.doc.shapes)
    expect(next.state.designs[main.id].doc.ins).toEqual(expected)
  }, 30_000)
  it('compares the insight source in time-shared funding instead of forcing the mana source', () => {
    const g = load('before-ward4'), main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    // Isolate the two real source documents from the fixture's benchmark gallery.
    for (const d of Object.values(g.state.designs)) if (d.name === 'audit candidate') d.name = 'fixture supply sample'
    g.saveDesign(main.id, fireStack(1))
    const cost = { insight: new Decimal('1e1000'), aether: new Decimal('1e1000') }
    const policy = growthPolicy(STRATEGIES.skilled, () => cost)
    policy(g)
    const insightRate = () => {
      const probe = new Game(deserialize(serialize(g.state))), plan = g.state.supplyPlans.insight
      probe.setBlueprint(plan.blueprint); probe.setLey(plan.ley)
      return probe.rate('insight')
    }
    const beforeRate = insightRate()
    const id = g.createDesign('audit insight source', { ...fireStack(7, 1 / Math.SQRT2, 2), ins: { text: 'ABC '.repeat(12) } })
    const paid = JSON.stringify(g.state.upgrades), stocks = JSON.stringify(g.state.res)
    policy(g)
    expect(g.state.supplyPlans.insight.blueprint.nodes.some(n => n.design === id)).toBe(true)
    expect(insightRate().gt(beforeRate)).toBe(true)
    expect(JSON.stringify(g.state.upgrades)).toBe(paid)
    expect(JSON.stringify(g.state.res)).toBe(stocks)
  }, 30_000)
  it('opens new legal drawing families as soon as methods unlock, without waiting for more capacity', () => {
    const g = new Game(); g.state.ward = 4
    const search = budgetGrowthSearch(), capacity = g.ctx().capacity
    expect(search(g).some(b => b.id.startsWith('BUDGET-P-'))).toBe(false)
    g.state.research.push('r.pent', 'r.star'); g.invalidate()
    expect(g.ctx().capacity).toBe(capacity)
    expect(search(g).some(b => b.id.startsWith('BUDGET-P-'))).toBe(true)
    expect(search(g).some(b => b.id.startsWith('BUDGET-R-'))).toBe(false)
    g.state.research.push('r.rose'); g.invalidate()
    expect(search(g).some(b => b.id.startsWith('BUDGET-R-'))).toBe(true)
  })
  it('refreshes lightweight geometry after a referenced child changes', () => {
    const g = load('before-ward4')
    const child = g.createDesign('lightweight child', fireStack(2))
    const parent = g.createDesign('lightweight parent', addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .6, rot: 0 }).doc)
    const before = g.productionShape(parent)!
    g.saveDesign(child, fireStack(4))
    const after = g.productionShape(parent)!, full = g.analysisFor(parent)!
    expect(after).not.toBe(before)
    expect(after).toMatchObject({ kind: full.kind, output: full.output, geometricFour: full.geometricFour })
    expect(after.quality).toBe(g.designQuality(parent))
    expect(after.output).not.toEqual(before.output)
  })
  it('lightweight delivery analysis matches full recognition and survives pure economic upgrades', () => {
    const g = load('before-ward4'), id = Object.values(g.state.designs).find(d => d.name === 'sim')!.id
    const full = g.analysisFor(id)!
    expect(g.productionShape(id)).toMatchObject({ kind: full.kind, output: full.output, geometricFour: full.geometricFour })
    expect(g.productionShape(id)!.quality).toBe(g.designQuality(id))
    const spy = vi.spyOn(g, 'productionShape')
    growthSource(g, id, 3)
    const calls = spy.mock.calls.length
    g.state.upgrades['u.ink']++; g.invalidate()
    const economical = growthSource(g, id, 3)
    expect(spy).toHaveBeenCalledTimes(calls)
    expect(economical).toEqual(growthSource(g, id, 3, false))
    g.state.upgrades['u.capacity']++; g.invalidate()
    const geometric = growthSource(g, id, 3)
    expect(spy.mock.calls.length).toBeGreaterThan(calls + 1)
    const actual = g.analysisFor(id)!
    expect(geometric.analysis).toMatchObject({ kind: actual.kind, output: actual.output, geometricFour: actual.geometricFour })
    g.saveDesign(id, fireStack(2))
    expect(growthSource(g, id, 3)).toEqual(growthSource(g, id, 3, false))
  })
  it('reuses supply analysis only until investments, library geometry or ley changes', () => {
    const g = load('before-ward3'), id = Object.values(g.state.designs).find(d => d.name === 'sim')!.id
    const compare = (ley = 3) => {
      const first = growthSource(g, id, ley)
      expect(growthSource(g, id, ley)).toBe(first)
      expect(first).toEqual(growthSource(g, id, ley, false))
      return first
    }
    const first = compare()
    g.state.res.mana = new Decimal('1e1000000')
    expect(compare()).toBe(first)
    g.state.upgrades['u.ink']++; g.invalidate()
    const upgraded = compare()
    expect(upgraded).not.toBe(first)
    g.saveDesign(id, fireStack(2))
    const redrawn = compare()
    expect(redrawn).not.toBe(upgraded)
    expect(compare(5)).not.toBe(redrawn)
  })
  it('reuses only physical candidates and recomputes decisions after stock, goals and geometry change',()=>{
    const g=load('before-ward4'),main=Object.values(g.state.designs).find(d=>d.name==='sim')!
    const analysis=g.analysisFor(main.id)!,flow=Object.fromEntries(Object.entries(analysis.output).map(([id,n])=>[id,new Decimal(n).mul('1e1000')]))
    const source={id:main.id,analysis,flow},ether={...source,id:'ether',flow:{...flow,aether:new Decimal('1e2000')}}
    const amps=[{id:'test-amp',analysis:{...analysis,m:1000,T:200}}]
    const compare=(cost:Record<string,Decimal>)=>{
      const args=[g,source,ether,amps,cost,3,0,.1,undefined,1,true,.1] as const
      expect(searchGrowthPlan(...args)).toEqual(searchGrowthPlan(...args,false))
    }
    compare({insight:new Decimal('1e1100'),aether:new Decimal('1e2100')})
    g.state.res.insight=new Decimal('1e1200')
    compare({insight:new Decimal('1e1100'),aether:new Decimal('1e2100')})
    compare({mana:new Decimal('1e1800')})
    amps[0].analysis.m=1.3;compare({insight:new Decimal('1e1300')})
    source.flow.fire=source.flow.fire.mul(100);compare({insight:new Decimal('1e1300')})
    g.state.upgrades['u.condense']++;g.invalidate();compare({mana:new Decimal('1e1600')})
  })
  it('predicts nonuniform occupied sites through both chains and a mixed material source without reading live rates', () => {
    const g = new Game()
    g.state.ward = 5
    g.state.research.push('r.ley', 'r.amplifier', 'r.splitter', 'r.pent', 'r.square')
    g.state.rules['core.pent'] = 'mastered'; g.state.rules['core.square'] = 'mastered'
    g.state.flags.altar = 1; g.state.flags['legacy.ampChain'] = 6
    g.state.upgrades['u.slots'] = 8; g.state.upgrades['u.capacity'] = 40; g.invalidate()
    const withAether = (doc: ReturnType<typeof emptyDoc>, r: number) => addShape(doc, 'pent', { cx: 0, cy: 0, R: r, rot: 0 }).doc
    const main = g.createDesign('mixed main', withAether(fireStack(1), .3))
    const ether = g.createDesign('mixed aether', addShape(withAether(emptyDoc(), 1), 'tri', { cx: 0, cy: 0, R: .3, rot: 0 }).doc)
    const material = g.createDesign('mixed material', withAether(addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .4, rot: 0 }).doc, .35))
    const amp = g.createDesign('test amplifier', circleAmp(8))
    const sites = [{ x: -.5, y: 0 }, { x: 0, y: 0 }, { x: .5, y: 0 }]
    const lines = [{ id: 'test-line', a: sites[0], b: sites[2] }]
    let sawBothChains = false
    const chains: number[][] = []
    // Reuse one Game/cache while changing occupancy, site order, the lens and
    // following capacity. Every run retains the same three geometric points.
    for (const [slots, lens, following] of [[8, 0, false], [9, 1, false], [10, 1, true]] as const) {
      g.state.upgrades['u.slots'] = slots - 1
      g.state.upgrades['rw.lens'] = lens
      if (following) g.state.research.push('r.sub.follow')
      g.invalidate()
      const m = growthSource(g, main, 1), e = growthSource(g, ether, 1), extra = growthSource(g, material, 1)
      expect(m.flow.fire.gt(0) && m.flow.aether.gt(0), JSON.stringify(m.flow)).toBe(true)
      expect(e.flow.fire.gt(0) && e.flow.aether.gt(0)).toBe(true)
      expect(extra.flow.earth.gt(0) && extra.flow.aether.gt(0)).toBe(true)
      const amps = [{ id: amp, analysis: g.analysisFor(amp)! }]
      const positions = Array.from({ length: slots }, (_, i) => sites[(slots + i) % sites.length])
      const points = positions.map((p, i) => ({ ...p, id: String(i), gen: true }))
      const occupied = analyzeLey(points, lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
      const multipliers = points.map(p => occupied.mul[p.id])
      const distinct = analyzeLey(sites.map((p, i) => ({ ...p, id: String(i), gen: true })), lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
      expect(Math.max(...multipliers)).toBeLessThan(Math.max(...Object.values(distinct.mul)))
      if (slots % 3) expect(new Set(multipliers.map(n => n.toPrecision(12))).size).toBeGreaterThan(1)
      for (const ratio of [.01, 1, 100]) {
        // Same physical occupancy, different role-to-site assignment and cache
        // key, without rebuilding the stats object between searches.
        positions.reverse(); multipliers.reverse()
        const cost = { mana: m.flow.fire.mul('1e8'), insight: m.flow.fire.mul('1e7'), aether: e.flow.aether.mul(1e8 * ratio) }
        const before = serialize(g.state), liveRate = vi.spyOn(g, 'rate').mockImplementation(() => { throw new Error('prediction read live rate') })
        let plan: ReturnType<typeof searchGrowthPlan>
        try {
          plan = searchGrowthPlan(g, m, e, amps, cost, multipliers, 1, .1, extra)
          expect(plan).toEqual(searchGrowthPlan(g, m, e, amps, cost, multipliers, 1, .1, extra, 1, true, .1, false))
          expect(serialize(g.state)).toBe(before)
        } finally { liveRate.mockRestore() }
        sawBothChains ||= plan.mainAmps >= 2 && plan.aetherAmps >= 2
        chains.push([plan.main, plan.aether, plan.mainAmps, plan.aetherAmps])
        const bp = growthBlueprint(g, plan), facilities = bp.nodes.filter(n => R.nodes.must(n.type).usesSlot)
        expect(facilities).toHaveLength(slots)
        expect(facilities.at(-1)?.id).toBe('growth-material')
        g.setBlueprint(bp); g.setLey({ pos: Object.fromEntries(facilities.map((n, i) => [n.id, positions[i]])), lines })
        for (const id of ['mana', 'insight', 'aether', 'earth'])
          expect(g.rate(id).sub(plan.rates[id] ?? 0).abs().div(g.rate(id).abs().max(1)).toNumber(), `${slots}/${lens}/${following}/${ratio}/${id}`).toBeLessThan(1e-8)
      }
    }
    expect(sawBothChains, JSON.stringify(chains)).toBe(true)
  })
  it('caches exact interstice geometry across economic and method changes without sharing sort order', () => {
    clearGeometryCache()
    const g = load('before-ward3'), doc = fireStack(4, .5, 2)
    let calls = 0
    const scan = (f: Parameters<typeof findInterstices>[0], sides: number[]) => { calls++; return findInterstices(f, sides) }
    const first = g.analyzeDoc(doc).features, expected = findInterstices(first, [3, 4, 6])
    const returned = memoizedInterstices(first, [3, 4, 6], scan)
    returned.reverse()
    expect(returned.length).toBeGreaterThan(0)
    returned[0].center.x += 1; returned[0].vertices[0].y += 1; returned[0].lines.push('mutated')
    g.state.upgrades['u.ink'] = (g.state.upgrades['u.ink'] ?? 0) + 1; g.invalidate()
    const economic = g.analyzeDoc(doc).features
    expect(memoizedInterstices(economic, [3, 4, 6], scan)).toEqual(expected)
    expect(calls).toBe(1)
    expect(memoizedInterstices(economic, [3], scan)).toEqual(findInterstices(economic, [3]))
    expect(calls).toBe(2)
    g.state.upgrades['u.ink']++; g.state.researchLv['r.d.incircle'] = 12; g.invalidate()
    const tuned = g.analyzeDoc(doc).features
    expect(memoizedInterstices(tuned, [3, 4, 6], scan)).toEqual(findInterstices(tuned, [3, 4, 6]))
    expect(calls).toBe(2)
    tuned.points[0].p.x += .01
    expect(memoizedInterstices(tuned, [3, 4, 6], scan)).toEqual(findInterstices(tuned, [3, 4, 6]))
    expect(calls).toBe(3)
    tuned.active[0].geom.vertices[0].y += .02
    expect(memoizedInterstices(tuned, [3, 4, 6], scan)).toEqual(findInterstices(tuned, [3, 4, 6]))
    expect(calls).toBe(4)
  })
  it('admits unlocked concentric designs during chapter I', () => {
    const g = new Game(), early = GROWTH_BUILDERS.filter(b => (b.tier ?? 1) === 1)
    expect(early.length).toBeGreaterThan(8)
    expect(early.every(b => b.build().shapes.every(s => g.isUnlocked('prim', s.prim)))).toBe(true)
    expect(g.analyzeDoc(fireStack(2)).output.fire).toBeGreaterThan(g.analyzeDoc(fireStack(1)).output.fire)
  })
  it.each(['before-reforge', 'before-ward2', 'before-ward3', 'before-ward4', 'before-unify', 'before-ward5', 'before-ward6', 'ward6-entry'])('finds legal serial delivery at %s', name => {
    const g = load(name), upgrades = JSON.stringify(g.state.upgrades), res = JSON.stringify(g.state.res)
    const main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, fireStack(7, 1 / Math.SQRT2, 2))
    growthPolicy(STRATEGIES.skilled)(g)
    expect(JSON.stringify(g.state.upgrades)).toBe(upgrades)
    expect(JSON.stringify(g.state.res)).toBe(res)
    expect(g.activeSigilNodes().size).toBe(g.slotsMax())
    expect(g.slotsUsed()).toBeLessThanOrEqual(g.slotsMax())
    expect(new Set(g.state.blueprint.links.map(l => l.id)).size).toBe(g.state.blueprint.links.length)
    expect(g.state.blueprint.nodes.every(n => g.isUnlocked('node', n.type))).toBe(true)
    expect(g.state.blueprint.links.every(l => g.canConnect(l.from, l.fromPort, l.to, l.toPort))).toBe(true)
    const independent = independentProduction(g), restored = new Game(deserialize(serialize(g.state)))
    for (const id of ['mana', 'insight', 'aether']) {
      expect(g.rate(id).sub(independent[id] ?? 0).abs().div(g.rate(id).abs().max(1)).toNumber(), id).toBeLessThan(1e-8)
      expect(restored.rate(id).eq(g.rate(id)), id).toBe(true)
    }
  }, 30_000)
  it('finds the audited aether chain instead of adding an idle generator to every slot', () => {
    const g = load('ward6-entry'), main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, fireStack(7, 1 / Math.SQRT2, 2))
    g.saveDesign('el-aether', { ...roseChambers(12, true), ins: { text: 'QRS '.repeat(12) } })
    const base = g.rate('aether')
    growthPolicy(STRATEGIES.skilled, () => ({ aether: base.mul('1e30') }))(g)
    expect(g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-aether-amp')).length).toBeGreaterThanOrEqual(10)
    expect(g.rate('aether').div(base).gt('1e20')).toBe(true)
    expect(g.slotsUsed()).toBe(g.slotsMax())
    expect(g.ley().model.points.length).toBeGreaterThanOrEqual(3)
    expect(g.ley().mean).toBeGreaterThan(1)
  }, 30_000)
  it('protects mixed currency recovery in the real source/slot budget', () => {
    const g = load('before-ward4'), main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, fireStack(1, .5, .5))
    g.state.flags['rebuild.u.aff.water'] = (g.state.upgrades['u.aff.water'] ?? 0) + 1
    growthPolicy(STRATEGIES.skilled)(g)
    expect(g.state.blueprint.nodes.some(n => n.id === 'growth-material')).toBe(true)
    expect(g.rate('water').gt(0)).toBe(true)
    expect(g.activeSigilNodes().size).toBe(g.slotsMax())
  })
  it('earns the chapter V ley capability with three real generators before optimizing throughput', () => {
    const g = load('before-ward6')
    delete g.state.flags['ability.ley']; g.state.research.push('r.sub.depth5'); g.invalidate()
    growthPolicy(STRATEGIES.skilled)(g)
    expect(g.leyPoints().filter(p => p.gen).length).toBeGreaterThanOrEqual(3)
    expect(g.ley().named).toContain('desargues')
    expect(g.ley().mean).toBeGreaterThan(1)
    expect(g.state.flags['ability.ley']).toBe(1)
    expect(g.canAdvanceWard()).toBe(true)
  }, 30_000)
  it('includes fused thunder and dust when selecting a source for paid investment recovery', () => {
    const g = load('before-ward6'), main = Object.values(g.state.designs).find(d => d.name === 'sim')!
    g.saveDesign(main.id, fireStack(5))
    for (const id of ['u.aff.wind', 'u.thunder', 'u.dust'])
      g.state.flags[`rebuild.${id}`] = (g.state.upgrades[id] ?? 0) + 1
    for (const id of ['wind', 'thunder', 'dust']) g.state.res[id] = new Decimal(0)
    g.invalidate(); const resources = JSON.stringify(g.state.res)
    growthPolicy(STRATEGIES.skilled)(g)
    expect(g.state.blueprint.nodes.some(n => n.id === 'growth-material')).toBe(true)
    expect(g.activeSigilNodes().size).toBe(g.slotsMax())
    for (const id of ['wind', 'thunder', 'dust']) expect(g.rate(id).gt(0), id).toBe(true)
    expect(JSON.stringify(g.state.res)).toBe(resources)
    g.tick(.5)
    for (const id of ['u.aff.wind', 'u.thunder', 'u.dust'])
      expect((g.state.upgrades[id] ?? 0) >= g.state.flags[`rebuild.${id}`] || g.canAfford({ [R.upgrades.must(id).currency]: g.upgradeCost(id) }), id).toBe(true)
  }, 30_000)
  it('stores aether without counting its large balance as mana output', () => {
    const g = load('ward6-entry')
    g.state.upgrades['u.law.aether'] = 2000
    g.state.res.aether = new Decimal(0); g.invalidate()
    growthPolicy(STRATEGIES.skilled, () => ({ aether: new Decimal('1e10000') }))(g)
    const independent = independentProduction(g)
    expect(g.rate('aether').gt(g.rate('mana'))).toBe(true)
    expect(g.rate('mana').sub(independent.mana ?? 0).abs().div(g.rate('mana').max(1)).toNumber()).toBeLessThan(1e-8)
  }, 30_000)
  it('uses every available slot for aether when the ordinary goal is already funded', () => {
    const g = load('ward6-entry'), cost = g.state.res.insight
    growthPolicy(STRATEGIES.skilled, () => ({ insight: cost, aether: g.state.res.aether.add('1e1000') }))(g)
    expect(g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-main-gen'))).toHaveLength(0)
    expect(g.rate('aether').gt(0)).toBe(true)
    expect(g.activeSigilNodes().size).toBe(g.slotsMax())
  }, 30_000)
  it('claims funded work stages before resetting and does not protect an already paid reward', () => {
    const g = load('final')
    g.state.album = []; delete g.state.flags.ending
    for (const id of Object.keys(g.state.flags)) if (/^album\./.test(id)) delete g.state.flags[id]
    g.invalidate()
    expect(claimableAlbumReward(g)).toBe(true)
    const initialUnities = g.state.life.unities
    const result = runSim({ start: serialize(g.state), strategy: STRATEGIES.skilled,
      maxHours: 30 / 3600, dt: 30, decideEvery: 30 }).game
    expect(result.state.life.unities).toBe(initialUnities)
    expect(result.state.album.filter(e => (e.stage ?? 3) >= 1).length).toBeGreaterThanOrEqual(3)
    result.state.album = []
    for (const id of Object.keys(result.state.researchLv)) if (id.startsWith('r.album.')) result.state.researchLv[id] = 0
    for (let slot = 0; slot < 3; slot++) result.state.researchLv[`r.album.${slot}.1`] = 12
    for (let slot = 0; slot < 7; slot++) for (let stage = 1; stage <= 3; stage++) result.state.flags[`album.${slot}.${stage}`] = 1
    result.invalidate()
    expect(claimableAlbumReward(result)).toBe(false)
  }, 60_000)
  it('keeps delivery and purchases on the same decision clock at different tick sizes', () => {
    const options = { strategy: STRATEGIES.skilled, expert: true, builders: GROWTH_BUILDERS, maxHours: 180 / 3600, decideEvery: 30 }
    const coarse = runSim({ ...options, dt: 30, onConfigure: growthPolicy(STRATEGIES.skilled) }).game
    const fine = runSim({ ...options, dt: 5, onConfigure: growthPolicy(STRATEGIES.skilled) }).game
    expect(fine.state.upgrades).toEqual(coarse.state.upgrades)
    expect(fine.state.research).toEqual(coarse.state.research)
    for (const id of R.resources.all().map(r => r.id)) expect(new Decimal(fine.state.res[id]).sub(coarse.state.res[id]).abs().div(coarse.state.res[id].max(1)).toNumber(), id).toBeLessThan(1e-8)
  }, 30_000)
})
