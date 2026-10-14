import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { createSubarraySample } from '../src/content/economy/subarray-samples'

const active = R.research.all().filter(r => !r.retired && !r.disabled)
const prepare = (ward: number) => {
  const g = new Game()
  g.state.ward = ward
  g.state.research = active.filter(r => (r.tier ?? 1) <= ward && !r.requiresFlag && !r.id.startsWith('r.sub.')).map(r => r.id)
  g.state.upgrades['u.capacity'] = 24
  g.invalidate()
  return g
}
const buy = (g: Game, id: string) => {
  const cost = g.researchCost(id)
  for (const [resource, amount] of Object.entries(cost)) g.state.res[resource] = new Decimal(amount)
  expect(g.researchReady(id), id).toBe(true)
  expect(g.research(id), id).toBe(true)
  for (const resource of Object.keys(cost)) expect(g.state.res[resource].eq(0), `${id}: ${resource}`).toBe(true)
}

describe('current research prerequisites and purchases', () => {
  it('has no missing, retired, disabled, excessive-level or circular research prerequisites', () => {
    const visit = (id: string, path: string[]) => {
      expect(path, `cycle: ${[...path, id].join(' -> ')}`).not.toContain(id)
      const r = R.research.must(id)
      for (const required of new Set([...r.requires, ...Object.keys(r.requiresLevels ?? {})])) {
        const q = R.research.get(required)
        expect(q, `${id}: ${required}`).toBeDefined()
        expect(q?.retired || q?.disabled, `${id}: ${required}`).not.toBe(true)
        expect(r.requiresLevels?.[required] ?? 1, `${id}: ${required}`).toBeLessThanOrEqual(q?.levels ?? 1)
        visit(required, [...path, id])
      }
    }
    for (const r of active) visit(r.id, [])
  })

  it.each(active.map(r => [r.id]))('purchases %s when its declared prerequisites and exact cost are met', id => {
    const g = new Game()
    g.state.ward = 6
    const r = R.research.must(id)
    const grant=(q:string)=>{if(g.state.research.includes(q))return;for(const p of R.research.must(q).requires)grant(p);g.state.research.push(q);g.state.researchLv[q]=r.requiresLevels?.[q]??1}
    for(const q of new Set([...r.requires,...Object.keys(r.requiresLevels??{})]))grant(q)
    if(r.id==='r.coating.capacity')grant('r.dimension.spheres');
    if(r.requiresPractice)g.state.dimensionProgress.practices[r.requiresPractice]=0
    for (const flag of [r.requiresFlag, r.visibleAfter]) if (flag) g.state.flags[flag] = 1
    if (r.gateRule) g.state.rules[r.gateRule] = 'mastered'
    g.invalidate()
    buy(g, id)
  })
})

describe('real sample application prerequisites', () => {
  it.each(['fire', 'aether'] as const)('%s supplies useful subarrays for structure, bandwidth and two layers', kind => {
    const g = prepare(3)
    expect(g.state.flags['ability.subSource']).toBeUndefined()
    const ids = createSubarraySample(g, kind)
    expect(ids).toHaveLength(2)
    expect(g.productionShape(ids[1])?.economy?.total.gt(0)).toBe(true)
    g.checkUnlocks()
    expect(g.state.flags['ability.subSource']).toBe(1)
    for (const id of ['r.sub.structure', 'r.sub.bandwidth', 'r.sub.depth2']) buy(g, id)
  })

  it('proves three actual layers before finite feedback is available', () => {
    const g = prepare(4)
    g.state.research.push('r.sub.depth3')
    g.state.life.unities = 1
    g.invalidate()
    expect(g.stats.get('sub.cycles')).toBe(0)
    const ids = createSubarraySample(g, 'fire')
    expect(ids).toHaveLength(4)
    expect(g.productionShape(ids[3])?.economy?.total.gt(0)).toBe(true)
    g.checkUnlocks()
    expect(g.state.flags['ability.subThree']).toBe(1)
    buy(g, 'r.sub.cycle')
    const cycle = createSubarraySample(g, 'cycle')
    expect(cycle).toHaveLength(3)
    expect(g.productionShape(cycle[2])?.economy?.total.gt(0)).toBe(true)
  })
})
