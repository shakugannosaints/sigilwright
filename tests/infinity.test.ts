import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { applyReset } from '../src/core/economy/reset'
import { deserialize, exportSave, importSave, serialize } from '../src/core/save/save'
import { SavePartsBuilder, joinSave } from '../src/core/save/parts'
import { executeTestCode } from '../src/content/testing/cheats'
import { suggest } from '../src/core/commands/parse'
import { R } from '../src/core/registry'
import { analyzeInfinity, traceInfinity } from '../src/core/infinity/analysis'
import { cloneProgram, INFINITY_STUDIES, readInfinity, seedProgram, type InfinityProgram, type InfinityModule } from '../src/core/infinity/model'
import { advanceInfinity, canResearchInfinity, deployInfinity, editInfinity, INFINITY_RESEARCH, researchInfinity, saveInfinityPattern, selectInfinityPath } from '../src/core/infinity/progression'

const studies = [...INFINITY_STUDIES]
function bifurcation(): InfinityProgram {
  const p = seedProgram(), m = p.modules[0]
  m.colors = ['blue', 'red', 'blue', 'red', 'blue', 'red']
  Object.assign(m.portals[0], { scale: .3, color: 'blue' })
  m.portals.push({ ...m.portals[0], id: 'p2', x: .4, rotation: 60, swap: true, color: 'red' })
  return p
}
// Preserve coverage of the original N0 -> N1 route via an actual v1 migration.
const enabled = () => {
  const g = new Game(); executeTestCode(g, 'thereisnospoon')
  g.state.infinity = readInfinity({ ...g.state.infinity, version: 1, ink: '25', totalInk: '25', active: seedProgram(), draft: seedProgram(), library: [seedProgram()] })
  return g
}

describe('hidden infinity gate and persistence', () => {
  it('leaves new and legacy saves entirely finite; the code is standalone and absent from help', () => {
    const g = new Game(), before = serialize(g.state)
    expect(g.state.infinity).toBeUndefined()
    expect(deserialize(before).infinity).toBeUndefined()
    expect(executeTestCode(g, 'thereisnospoon extra')).toBe(false)
    expect(serialize(g.state)).toBe(before)
    expect(suggest('thereis')).toEqual([])
    expect(R.commands.all().some(c => c.verbs.includes('thereisnospoon'))).toBe(false)
    expect(INFINITY_RESEARCH.every(r => !R.research.has(r.id))).toBe(true)
  })
  it('opens one finite experiment without changing old progress; repeat entry never refills or replaces it', () => {
    const g = new Game(), old = serialize(g.state)
    expect(executeTestCode(g, ' THEREISNOSPOON ')).toBe(true)
    const s = g.state.infinity!
    expect(analyzeInfinity(s.active, s.studies).sustained).toBe(false)
    expect(s.reachedN0).toBeUndefined()
    expect(s.ink.eq(0)).toBe(true)
    expect(s.studies).toEqual([])
    expect(s.library).toHaveLength(1)
    s.ink = new Decimal(3); s.draft.name = 'my edited seed'
    executeTestCode(g, 'thereisnospoon')
    expect(s.ink.eq(3)).toBe(true)
    expect(s.draft.name).toBe('my edited seed')
    const without = { ...g.state }; delete without.infinity
    expect(serialize(without)).toBe(old)
  })
  it('old research cheats never grant or complete infinity content', () => {
    const g = new Game()
    executeTestCode(g, 'blacksheepwall')
    expect(g.state.infinity).toBeUndefined()
    executeTestCode(g, 'whosyourdaddy')
    expect(g.state.infinity).toBeUndefined()
    executeTestCode(g, 'thereisnospoon')
    const before = JSON.stringify(g.state.infinity)
    executeTestCode(g, 'whosyourdaddy')
    expect(JSON.stringify(g.state.infinity)).toBe(before)
    const n0 = enabled(); n0.state.infinity!.ink = new Decimal(7)
    const reached = JSON.stringify(n0.state.infinity)
    executeTestCode(n0, 'whosyourdaddy')
    expect(JSON.stringify(n0.state.infinity)).toBe(reached)
  })
  it('round trips draft, active array, ink, library and path through exports and background parts', () => {
    const g = enabled(), s = g.state.infinity!
    s.studies = studies; s.ink = new Decimal('1e350'); s.active = bifurcation(); s.draft = seedProgram(); s.reachedN1 = 0; s.path = ['p1', 'p2']
    const restored = importSave(exportSave(g.state))
    expect(restored.infinity?.ink.eq('1e350')).toBe(true)
    expect(restored.infinity?.draft).toEqual(s.draft)
    expect(restored.infinity?.active).toEqual(s.active)
    expect(restored.infinity?.reachedN1).toBe(0)
    expect(restored.infinity?.path).toEqual(['p1', 'p2'])
    const image = { ...new SavePartsBuilder().capture(g.state), seq: 1 }
    expect(deserialize(joinSave(image)!).infinity?.ink.eq('1e350')).toBe(true)
    applyReset(g.state, g.stats, 'unity')
    expect(g.state.infinity).toBe(s)
  })
  it('fails closed on malformed infinity data and rejects nonfinite geometry', () => {
    expect(readInfinity({ unlocked: true })).toBeUndefined()
    const raw = JSON.parse(JSON.stringify(enabled().state.infinity))
    raw.active.modules[0].portals[0].scale = 'Infinity'
    expect(readInfinity(raw)).toBeUndefined()
    const g = enabled(), p = seedProgram()
    p.modules[0].portals[0].x = NaN
    expect(editInfinity(g, p)).toBe(false)
  })
})

describe('finite recursive graph certificates', () => {
  it('recognizes a countable single loop and a genuinely branching two-colour loop', () => {
    expect(analyzeInfinity(seedProgram(), []).sustained).toBe(true)
    expect(analyzeInfinity(seedProgram(), []).fractal).toBe(false)
    const a = analyzeInfinity(bifurcation(), studies)
    expect(a.sustained && a.branching && a.fractal).toBe(true)
    expect(a.portals.every(e => e.live)).toBe(true)
    expect(a.rate).toBeLessThanOrEqual(a.capacity)
  })
  it('rotation plus colour exchange restores alternating sixfold correspondence', () => {
    const p = bifurcation(); p.modules[0].portals[1].swap = false
    const broken = analyzeInfinity(p, studies)
    expect(broken.portals[1].reason).toBe('alignment')
    expect(broken.fractal).toBe(false)
    p.modules[0].portals[1].swap = true
    expect(analyzeInfinity(p, studies).fractal).toBe(true)
  })
  it('does not count coincident portals, off-ring geometry or locked paint as independent choices', () => {
    const p = bifurcation(); p.modules[0].portals[1].x = -.4
    expect(analyzeInfinity(p, studies).portals.every(e => e.reason === 'overlap')).toBe(true)
    expect(analyzeInfinity(p, studies).fractal).toBe(false)
    p.modules[0].portals[1].x = .9
    expect(analyzeInfinity(p, studies).portals[1].reason).toBe('boundary')
    expect(analyzeInfinity(bifurcation(), []).sustained).toBe(false)
  })
  it('detects deep dead ends and rejects deterministic red-blue alternation', () => {
    const p = bifurcation(), a = p.modules[0]
    const b: InfinityModule = { ...cloneProgram(p).modules[0], id: 'B', name: 'B', portals: [] }
    a.portals[1].target = 'B'; p.modules.push(b)
    expect(analyzeInfinity(p, studies).portals[1].reason).toBe('terminal')
    expect(analyzeInfinity(p, studies).fractal).toBe(false)
    a.portals = [{ ...a.portals[0], target: 'B' }]
    b.portals = [{ ...a.portals[0], id: 'p3', target: 'A', color: 'red' }]
    const result = analyzeInfinity(p, studies)
    expect(result.sustained && result.twoColors).toBe(true)
    expect(result.branching).toBe(false)
  })
  it('accepts choices on multi-module return cycles and ignores unreachable decorative branches', () => {
    const p = bifurcation(), b = cloneProgram(p).modules[0]
    b.id = 'B'; b.name = 'B'; b.portals = [{ ...b.portals[0], id: 'p3', target: 'A' }]
    p.modules[0].portals.forEach(e => { e.target = 'B' }); p.modules.push(b)
    expect(analyzeInfinity(p, studies).fractal).toBe(true)
    p.root = 'C'; p.modules.push({ ...seedProgram().modules[0], id: 'C', portals: [] })
    expect(analyzeInfinity(p, studies).fractal).toBe(false)
  })
  it('certifies scale compensation and resolves live path prefixes without enumerating infinity', () => {
    const p = bifurcation(); p.modules[0].portals[0].scale = .24
    expect(analyzeInfinity(p, studies.filter(id => id !== 'compensation')).portals[0].reason).toBe('attenuation')
    expect(analyzeInfinity(p, studies).fractal).toBe(true)
    expect(traceInfinity(p, studies, ['p1', 'p2', 'missing', 'p1']).path).toEqual(['p1', 'p2'])
    expect(traceInfinity(p, studies, Array(100).fill('p1')).path).toHaveLength(64)
  })
})

describe('infinity economy and progression', () => {
  it('settles equal online/offline time equally, and keeps production running while a draft is broken', () => {
    const a = enabled(), b = new Game(deserialize(serialize(a.state)))
    for (let i = 0; i < 100; i++) a.tick(.1)
    const report = b.simulate(10)
    expect(report.infinityInk.gt(0)).toBe(true)
    expect(b.state.res.infinityInk).toBeUndefined()
    expect(a.state.infinity!.ink.toNumber()).toBeCloseTo(b.state.infinity!.ink.toNumber(), 8)
    const p = cloneProgram(a.state.infinity!.draft); p.modules[0].portals = []
    editInfinity(a, p)
    expect(deployInfinity(a)).toBe(false)
    const ink = a.state.infinity!.ink
    advanceInfinity(a.state, 10)
    expect(a.state.infinity!.ink.gt(ink)).toBe(true)
  })
  it('charges old resources and raw ink once, with prerequisites and real construction gates', () => {
    const g = enabled()
    expect(researchInfinity(g, 'observe')).toBe(true)
    g.state.infinity!.ink = new Decimal(5000)
    const before = g.state.infinity!.ink
    expect(researchInfinity(g, 'blue')).toBe(false)
    expect(g.state.infinity!.ink.eq(before)).toBe(true)
    g.state.res.insight = new Decimal(2000); g.state.res.water = new Decimal(2000); g.state.res.fire = new Decimal(2000)
    expect(researchInfinity(g, 'blue')).toBe(true)
    expect(g.state.res.insight.eq(1950)).toBe(true)
    expect(researchInfinity(g, 'blue')).toBe(false)
    expect(canResearchInfinity(g, 'return')).toBe(false)
    const p = cloneProgram(g.state.infinity!.draft); p.modules[0].portals[0].rotation = 60
    expect(editInfinity(g, p)).toBe(true)
    expect(researchInfinity(g, 'return')).toBe(true)
    const painted = bifurcation(); painted.modules[0].portals[1].swap = false
    expect(editInfinity(g, painted)).toBe(true)
    expect(researchInfinity(g, 'exchange')).toBe(true)
    expect(canResearchInfinity(g, 'fractal')).toBe(false)
    expect(editInfinity(g, bifurcation())).toBe(true)
    expect(researchInfinity(g, 'fractal')).toBe(true)
    expect(g.state.infinity!.reachedN1).toBe(0)
    expect(g.state.infinity!.active).toEqual(bifurcation())
    expect(selectInfinityPath(g, ['p2', 'p1'])).toBe(true)
    expect(g.state.infinity!.path).toEqual(['p2', 'p1'])
  })
  it('keeps named library snapshots independent of subsequent draft changes', () => {
    const g = enabled()
    const p = cloneProgram(g.state.infinity!.draft); p.name = 'my loop'
    editInfinity(g, p); saveInfinityPattern(g)
    const change = cloneProgram(g.state.infinity!.draft); change.modules[0].portals[0].rotation = 60
    editInfinity(g, change)
    expect(g.state.infinity!.library[1].modules[0].portals[0].rotation).toBe(0)
    expect(deployInfinity(g)).toBe(true)
    expect(g.state.infinity!.active.modules[0].portals[0].rotation).toBe(60)
  })
})
