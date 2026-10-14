import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { paintContext, paintGrade } from '../src/core/paint/progression'
import { PAINT_LAWS, paintCaps, paintCoefficient } from '../src/core/paint/types'
import { applyReset } from '../src/core/economy/reset'
import { serialize, deserialize } from '../src/core/save/save'

function graduate() {
  const g = new Game(); g.state.ward = 6; g.state.flags.ending = 1
  for (const resource of R.resources.all()) g.state.res[resource.id] = new Decimal('1e100000')
  g.invalidate(); return g
}
describe('optional graduation coloring research', () => {
  it('keeps all coloring unavailable before graduation and entry is paid, not gifted', () => {
    const g = new Game(); g.state.ward = 6
    expect(g.researchVisible('r.coating.entry')).toBe(false)
    expect(g.researchReady('r.coating.entry')).toBe(false)
    expect(paintContext(g.state)).toBeUndefined()
    g.state.flags.ending = 1; g.invalidate()
    expect(g.researchReady('r.coating.entry')).toBe(true)
    expect(g.research('r.coating.entry')).toBe(false)
    expect(g.hasResearch('r.dimension.entry')).toBe(false)
  })
  it('opens three basic colors independently and aether after the four basics', () => {
    const g = graduate(); expect(g.research('r.coating.entry')).toBe(true)
    expect(paintContext(g.state)?.colors).toEqual(['fire'])
    expect(g.researchReady('r.coating.color.aether')).toBe(false)
    for (const e of ['wind', 'water', 'earth']) expect(g.research('r.coating.color.' + e)).toBe(true)
    expect(g.research('r.coating.color.aether')).toBe(true)
    expect(paintContext(g.state)?.colors).toHaveLength(5)
    expect(g.researchReady('r.dimension.entry')).toBe(true)
  })
  it('caps single, bulk and automated purchases at the explicit mainline stage', () => {
    const g = graduate(); g.research('r.coating.entry')
    expect(g.researchN('r.coating.refine.core')).toBe(2)
    expect(g.research('r.coating.refine.core')).toBe(false)
    expect(g.researchReady('r.coating.capacity')).toBe(false)
    g.state.research.push('r.dimension.spheres'); g.invalidate()
    expect(g.researchLimit('r.coating.refine.core')).toBe(4)
    expect(g.researchN('r.coating.refine.core')).toBe(2)
    expect(g.researchN('r.coating.capacity')).toBe(1)
    expect(paintContext(g.state)?.budget).toBe(12)
    g.state.research.push('r.dimension.compound'); g.invalidate()
    expect(paintGrade(g.state)).toBe(6)
    expect(g.researchN('r.coating.refine.core')).toBe(8)
    expect(g.researchN('r.coating.capacity')).toBe(4)
    expect(paintContext(g.state)?.budget).toBe(48)
  })
  it('applies first-study discount once, never to refinement, and keeps the final bound', () => {
    const g = graduate(); g.research('r.coating.entry'); g.state.research.push('r.dimension.spheres')
    const full = g.researchCost('r.coating.law.weave').insight
    g.state.researchDiscoveries.push('r.coating.law.weave'); g.invalidate()
    expect(g.researchCost('r.coating.law.weave').insight.eq(full.mul(.5))).toBe(true)
    expect(g.research('r.coating.law.weave')).toBe(true)
    g.state.researchDiscoveries.push('r.coating.refine.weave')
    expect(g.researchDiscount('r.coating.refine.weave')).toBe(1)
    const ctx = { version: 1 as const, grade: 6, budget: 48, colors: [], laws: [...PAINT_LAWS], levels: Object.fromEntries(PAINT_LAWS.map(l => [l, 12])) }
    const caps = paintCaps(ctx)
    expect(caps.reduce((n, c) => n * (1 + c), 1)).toBeCloseTo(3.5)
    expect(paintCoefficient(ctx, 'core')).toBeCloseTo(1.05)
  })
  it('preserves purchased palettes, precision and quota through all original resets and save loading', () => {
    const g = graduate(); g.research('r.coating.entry'); g.research('r.coating.color.water'); g.researchN('r.coating.refine.core')
    const before = paintContext(g.state)
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(g.state, g.stats, layer); g.invalidate()
      expect(paintContext(g.state)).toEqual(before)
    }
    expect(paintContext(deserialize(serialize(g.state)))).toEqual(before)
  })
})
