import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { cloneSaveState } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { analyzeLey, type LeyPoint } from '../src/core/ley/ley'
import { validStroke } from '../src/core/ley/geometry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { circleAmp, fireStack } from '../tools/simulator/growth-designs'
import { independentProduction } from '../tools/audits/manual-economy-model'
import { leyStrategyCandidates, leyStrategyContextKey, selectLeyStrategy } from '../tools/simulator/ley-strategy'

const unlocked = () => {
  const g = new Game(); g.state.ward = 5
  g.state.research.push('r.ley', 'r.ley2', 'r.amplifier', 'r.pent', 'r.ley.tangent', 'r.ley.orbit', 'r.ley.junction',
    ...Array.from({ length: 9 }, (_, i) => `r.amp.${i + 2}`))
  g.state.upgrades['u.slots'] = 5; g.state.upgrades['rw.lines'] = 3; g.state.upgrades['rw.lens'] = 1
  g.state.stars.push('s5.slot', 's5.slot2')
  g.state.flags.altar = 1
  for (const n of R.leyNamed.all()) g.state.flags[`ley.${n.id}`] = 1
  g.invalidate()
  return g
}
const points = (n: number): LeyPoint[] => Array.from({ length: n }, (_, i) => ({ id: `node-${i}`, x: (i % 3 - 1) * .6, y: 0, gen: i < 3 }))
const blueprint = (altar = false) => {
  const g = unlocked(), fire = g.createDesign('source', fireStack(1)), amp = g.createDesign('amplifier', circleAmp(2))
  const ether = g.createDesign('aether', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  for (let pass = 0; pass < 3; pass++) for (const id of [fire, amp, ether]) g.notice(g.analysisFor(id)!)
  const count = g.slotsMax()
  expect(count).toBeGreaterThanOrEqual(10)
  const nodes = Array.from({ length: count }, (_, i) => ({ id: `node-${i}`, type: 'sigil', design: i === 0 ? fire : i === 1 ? ether : amp, x: i * 100, y: 0, cfg: { combined: 1 } }))
  g.setBlueprint({ nodes: [...nodes, { id: 'sink', type: altar ? 'altar' : 'condenser', x: 500, y: 100 }],
    links: [['node-0','node-2'],['node-2','node-3'],['node-3','sink'],['node-1','node-4'],['node-4','node-5']].map(([from,to],i) => ({ id: `wire-${i}`, from, to, fromPort: 'out', toPort: 'in' })) })
  g.setLey({ pos: Object.fromEntries(points(count).map(p => [p.id, { x: p.x, y: p.y }])), lines: [{ id: 'original', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] })
  return g
}
const paid = (g: Game) => JSON.stringify({ res: g.state.res, upgrades: g.state.upgrades, research: g.state.research, researchLv: g.state.researchLv,
  stars: g.state.stars, flags: g.state.flags, life: g.state.life, designs: g.state.designs, blueprint: g.state.blueprint })

describe('bounded ley strategy', () => {
  it('keeps physical occupancy and legal budgets for 17 instances while retaining every unlocked family in eight choices', () => {
    const g = unlocked(), actual = points(17), original = JSON.stringify(g.state)
    const candidates = leyStrategyCandidates(g, actual)
    expect(candidates).toHaveLength(8)
    expect(candidates[0].id).toBe('baseline')
    expect(candidates.some(c => c.id === 'spread-line')).toBe(true)
    expect(candidates.some(c => c.named.includes('desargues'))).toBe(true)
    expect(new Set(candidates.flatMap(c => c.families))).toEqual(new Set(['tangent', 'orbit', 'junction']))
    for (const candidate of candidates) {
      expect(candidate.multipliers).toHaveLength(actual.length)
      expect(candidate.layout.lines.length).toBeLessThanOrEqual(g.leyCtx().maxLines)
      expect(candidate.layout.lines.every(l => validStroke(l, 1 + 1e-10))).toBe(true)
      expect(Object.values(candidate.layout.pos).every(p => Math.hypot(p.x,p.y) <= 1 + 1e-10)).toBe(true)
      expect(Object.values(candidate.layout.pos).every(p => Object.keys(p).sort().join(',') === 'x,y')).toBe(true)
      const positioned = actual.map(p => ({ ...p, ...candidate.layout.pos[p.id] }))
      const analysis = analyzeLey(positioned, candidate.layout.lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
      expect(candidate.multipliers).toEqual(positioned.map(p => analysis.mul[p.id]))
    }
    expect(JSON.stringify(g.state)).toBe(original)
    expect(leyStrategyCandidates(g, actual)).toEqual(candidates)
    expect(leyStrategyCandidates(g, actual, g.state.ley, { limit: 20 }).length).toBeLessThanOrEqual(20)
  })

  it('uses current gates, tuning, exact instance count and collection state instead of a stale geometry cache', () => {
    const g = unlocked(), actual = points(10), full = leyStrategyCandidates(g, actual)
    const key = leyStrategyContextKey(g)
    g.state.research = g.state.research.filter(id => !['r.ley.tangent','r.ley.orbit','r.ley.junction','r.ley2'].includes(id))
    g.state.upgrades['rw.lines'] = 0; g.invalidate()
    expect(leyStrategyContextKey(g)).not.toBe(key)
    const limited = leyStrategyCandidates(g, actual)
    expect(limited.flatMap(c => c.families)).toEqual([])
    expect(limited.every(c => c.layout.lines.length <= g.leyCtx().maxLines)).toBe(true)
    expect(limited.some(c => c.named.includes('desargues'))).toBe(false)
    expect(leyStrategyCandidates(g, actual.slice(0, 7)).every(c => c.multipliers.length === 7)).toBe(true)
    g.state.research.push('r.ley2', 'r.ley.tangent','r.ley.orbit','r.ley.junction')
    g.state.upgrades['rw.lines'] = 3; g.state.research.push('r.d.ley.line'); g.state.researchLv['r.d.ley.line'] = 2; g.invalidate()
    const tuned = leyStrategyCandidates(g, actual)
    expect(tuned.find(c => c.id === 'spread-line')!.multipliers).not.toEqual(full.find(c => c.id === 'spread-line')!.multipliers)
    g.state.ward = 4; g.invalidate()
    const closed = leyStrategyCandidates(g, actual)
    expect(closed).toHaveLength(1); expect(closed[0].multipliers.every(m => m === 1)).toBe(true)
  })

  it.each(['mana','insight','aether'])('selects by the complete native %s blueprint and verifies the independent projection with two native calls', currency => {
    const g = blueprint(currency === 'insight'), before = paid(g), candidates = leyStrategyCandidates(g)
    const probe = Game.fromPreparedSave(cloneSaveState(g.state))
    const rates = candidates.map(c => {
      probe.setLey(c.layout)
      const rate = probe.rate(currency)
      expect(c.multipliers).toEqual(probe.leyPoints().map(p => probe.ley().mul[p.id]))
      expect(probe.leyPoints().map(p => [p.id, p.gen])).toEqual(g.leyPoints().map(p => [p.id, p.gen]))
      return rate
    })
    const maximum = rates.reduce((a,b) => a.max(b))
    expect(maximum.gt(0)).toBe(true)
    const chosen = selectLeyStrategy(g, currency, { evaluate: current => independentProduction(current)[currency] ?? new Decimal(0) })
    expect(chosen.nativeEvaluations).toBe(2)
    expect(chosen.rate.div(maximum).sub(1).abs().lt(1e-10)).toBe(true)
    expect(chosen.rate.gte(chosen.baselineRate)).toBe(true)
    expect(chosen.candidate.multipliers).toEqual(g.leyPoints().map(p => g.ley().mul[p.id]))
    expect(paid(g)).toBe(before)
  })

  it('retains an actual Desargues construction for the chapter gate, including spare facilities', () => {
    const g = blueprint(), result = selectLeyStrategy(g, 'mana', { requireNamed: 'desargues', evaluate: current => independentProduction(current).mana })
    expect(result.candidate.named).toContain('desargues')
    expect(g.ley().named).toContain('desargues')
    expect(Object.keys(result.candidate.layout.pos)).toHaveLength(g.leyPoints().length)
    expect(g.leyPoints().filter(p => p.gen)).toHaveLength(2)
  })

  it('rejects a mana score substituted for aether and restores the original layout on evaluation failure', () => {
    const g = blueprint(), original = JSON.stringify(g.state.ley), before = paid(g)
    expect(() => selectLeyStrategy(g, 'aether', { evaluate: current => current.rate('mana') })).toThrow('Ley projection differs')
    expect(JSON.stringify(g.state.ley)).toBe(original)
    expect(paid(g)).toBe(before)
  })
})
