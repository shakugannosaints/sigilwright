import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { serialize, deserialize } from '../src/core/save/save'
import { executeTestCode } from '../src/content/testing/cheats'
import { acknowledgeN0, analyzeThreshold, canResearchThreshold, enterN0, researchThreshold, THRESHOLD_RESEARCH } from '../src/core/infinity/threshold'
import { advanceInfinity, deployInfinity, editInfinity, researchInfinity } from '../src/core/infinity/progression'
import { cloneProgram, readInfinity, seedProgram, THRESHOLD_STUDIES } from '../src/core/infinity/model'

function experiment() {
  const g = new Game()
  executeTestCode(g, 'thereisnospoon')
  return g
}
function paid() {
  const g = experiment(); g.state.flags.ending = 1
  for (const r of THRESHOLD_RESEARCH) {
    for (const [id, n] of Object.entries(r.cost)) g.state.res[id] = new Decimal(n)
    expect(researchThreshold(g, r.id)).toBe(true)
  }
  return g
}

describe('graduation to N0 foundations', () => {
  it('needs graduation, an ordered chain, and atomic fixed resource payments', () => {
    const g = experiment(), first = THRESHOLD_RESEARCH[0]
    for (const [id, n] of Object.entries(first.cost)) g.state.res[id] = new Decimal(n)
    expect(researchThreshold(g, 'scale')).toBe(false)
    g.state.flags.ending = 1
    const before = serialize(g.state)
    expect(researchThreshold(g, 'recursion')).toBe(false)
    expect(serialize(g.state)).toBe(before)
    const aether = g.state.res.aether
    g.state.res.aether = aether.mul(.99)
    const insight = g.state.res.insight
    expect(researchThreshold(g, 'scale')).toBe(false)
    expect(g.state.res.insight.eq(insight)).toBe(true)
    g.state.res.aether = aether
    expect(researchThreshold(g, 'scale')).toBe(true)
    expect(g.state.res.insight.eq(0) && g.state.res.aether.eq(0)).toBe(true)
    expect(researchThreshold(g, 'scale')).toBe(false)
    g.state.res.insight = new Decimal('1e1000'); g.state.res.aether = new Decimal('1e1000')
    expect(THRESHOLD_RESEARCH[0].cost).toEqual(first.cost)
    expect(THRESHOLD_RESEARCH.every(r => !R.research.has(r.id))).toBe(true)
  })
  it('does not produce ink, deploy or buy N0 research while still finite, including offline', () => {
    const g = paid(); editInfinity(g, seedProgram())
    advanceInfinity(g.state, 10000)
    const report = g.simulate(90)
    expect(g.state.infinity!.ink.eq(0)).toBe(true)
    expect(report.infinityInk).toBeUndefined()
    expect(researchInfinity(g, 'observe')).toBe(false)
    expect(deployInfinity(g)).toBe(false)
    expect(g.state.infinity!.reachedN0).toBeUndefined()
  })
  it('keeps finite precision, depth, return structure and contribution independent', () => {
    const g = experiment(); editInfinity(g, seedProgram())
    const finitePrecision = g.ctx().precision, finiteDepth = g.economicSubDepth()
    const before = analyzeThreshold(g)
    expect(before.cycle).toBe(true)
    expect(before.retained).toBe(false)
    expect(before.layers).not.toBeNull()
    g.state.infinity!.thresholdStudies = ['scale']
    expect(analyzeThreshold(g).precision).toBeCloseTo(before.precision / 10, 12)
    g.state.infinity!.thresholdStudies.push('precision')
    expect(analyzeThreshold(g).stop).toBe('depth')
    expect(analyzeThreshold(g).retained).toBe(false)
    g.state.infinity!.thresholdStudies.push('feedback')
    expect(analyzeThreshold(g).retained).toBe(true)
    expect(analyzeThreshold(g).stop).toBe('depth')
    g.state.infinity!.thresholdStudies.push('recursion')
    expect(analyzeThreshold(g).layers).toBeNull()
    expect(g.ctx().precision).toBe(finitePrecision)
    expect(g.economicSubDepth()).toBe(finiteDepth)
    expect(enterN0(g)).toBe(false)
  })
  it('requires a real loop after all purchases and checks every returning link', () => {
    const g = paid(), s = g.state.infinity!
    expect(enterN0(g)).toBe(false) // A -> B, then ends
    const p = cloneProgram(s.draft)
    p.modules[1].portals = [{ ...p.modules[0].portals[0], id: 'p2', target: 'A', scale: .4, x: .3 }]
    expect(editInfinity(g, p)).toBe(true)
    expect(analyzeThreshold(g).cycle).toBe(true)
    expect(enterN0(g)).toBe(false) // A still attenuates at .24
    p.modules[0].portals[0].scale = .3
    p.modules[1].portals[0].x = .8
    editInfinity(g, p)
    expect(enterN0(g)).toBe(false) // B outside parent
    p.modules[1].portals[0].x = .3
    editInfinity(g, p)
    expect(analyzeThreshold(g).ready).toBe(true)
    expect(enterN0(g)).toBe(true)
    expect(s.active).toEqual(p)
    expect(s.ink.eq(25)).toBe(true)
    advanceInfinity(g.state, 1)
    expect(s.ink.gt(25) && s.ink.lte(29)).toBe(true)
  })
  it('rejects pre-N0 branching and does not accept an unreachable cycle', () => {
    const g = paid(), p = seedProgram()
    p.modules[0].portals.push({ ...p.modules[0].portals[0], id: 'p2', x: .4 })
    expect(editInfinity(g, p)).toBe(false)
    p.modules[0].portals.pop()
    p.modules.push({ id: 'B', name: 'B', colors: [...p.modules[0].colors], portals: [] }); p.root = 'B'
    expect(editInfinity(g, p)).toBe(true)
    expect(enterN0(g)).toBe(false)
  })
})

describe('N0 carry and saved ceremony', () => {
  it('resets the finite cycle once while preserving knowledge, drawings and permanent progress', () => {
    const g = paid(); executeTestCode(g, 'whosyourdaddy')
    editInfinity(g, seedProgram())
    const s = g.state, original = deserialize(serialize(s))
    for (const id of Object.keys(s.res)) s.res[id] = new Decimal('1e250')
    s.upgrades['u.ink'] = 12
    expect(enterN0(g)).toBe(true)
    expect(s.research).toEqual(original.research)
    expect(s.researchLv).toEqual(original.researchLv)
    expect(s.designs).toEqual(original.designs)
    expect(s.album).toEqual(original.album)
    expect(s.ward).toBe(6)
    expect(s.flags.ending).toBe(1)
    expect(s.upgrades['u.ink']).toBeUndefined()
    expect(Object.values(s.res).every(d => d.eq(0) && d.isFinite())).toBe(true)
    expect(s.blueprint.nodes).toHaveLength(1)
    expect(s.blueprint.nodes[0].type).toBe('condenser')
    expect(s.blueprint.links).toEqual([])
    expect(s.infinity!.n0RitePending).toBe(true)
    s.res.mana = new Decimal(123)
    const loaded = new Game(deserialize(serialize(s)))
    expect(loaded.state.infinity!.n0RitePending).toBe(true)
    expect(enterN0(loaded)).toBe(false)
    expect(loaded.state.res.mana.eq(123)).toBe(true)
    acknowledgeN0(loaded); acknowledgeN0(loaded)
    expect(loaded.state.infinity!.n0RitePending).toBeUndefined()
    expect(loaded.state.infinity!.ink.eq(25)).toBe(true)
    expect(canResearchThreshold(loaded, 'scale')).toBe(false)
    expect(deserialize(serialize(loaded.state)).infinity!.n0RitePending).toBeUndefined()
  })
  it('migrates v1 as already N0 without another reset, payment or animation', () => {
    const old = { ...experiment().state.infinity, version: 1, ink: '123', totalInk: '500', studies: ['observe'], active: seedProgram(), draft: seedProgram() }
    const s = readInfinity(old)!
    expect(s.version).toBe(2)
    expect(s.thresholdStudies).toEqual(THRESHOLD_STUDIES)
    expect(s.reachedN0).toBe(0)
    expect(s.n0RitePending).toBeUndefined()
    expect(s.ink.eq(123)).toBe(true)
    expect(s.studies).toEqual(['observe'])
    expect(readInfinity(JSON.parse(JSON.stringify(s)))).toEqual(s)
  })
  it('fails closed when v2 foundations or reachedN0 are malformed', () => {
    const s = paid().state.infinity!
    const broken = readInfinity({ ...s, thresholdStudies: ['scale', 'recursion', 'anchor'], reachedN0: 0, n0RitePending: true, ink: 'Infinity', studies: ['fractal'], reachedN1: 0 })!
    expect(broken.thresholdStudies).toEqual(['scale'])
    expect(broken.reachedN0).toBeUndefined()
    expect(broken.n0RitePending).toBeUndefined()
    expect(broken.studies).toEqual([])
    expect(broken.ink.eq(0)).toBe(true)
    expect(broken.reachedN1).toBeUndefined()
    expect(readInfinity({ ...s, reachedN0: -1 })!.reachedN0).toBeUndefined()
  })
})
