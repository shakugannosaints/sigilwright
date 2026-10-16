import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { paintContext, paintGrade, planarPaintGrade, PLANAR_PAINT_STAGES } from '../src/core/paint/progression'
import { PAINT_LAWS, paintCaps, paintCoefficient } from '../src/core/paint/types'
import { applyReset } from '../src/core/economy/reset'
import { serialize, deserialize } from '../src/core/save/save'

function graduate() {
  const g = new Game(); g.state.ward = 6; g.state.flags.ending = 1
  g.state.research.push('r.square','r.hex','r.segment','r.sub.curve','r.spiral')
  for (const resource of R.resources.all()) g.state.res[resource.id] = new Decimal('1e100000')
  g.invalidate(); return g
}
describe('coloring studies across planar and spatial progression', () => {
  it('keeps coloring out of early geometry and requires curve practice and the final curve study', () => {
    const g = new Game()
    g.state.research.push('r.square','r.hex','r.segment','r.pent','r.sub','r.arc')
    for (let ward=1;ward<=3;ward++) {
      g.state.ward=ward;g.invalidate()
      expect(R.research.all().filter(r=>r.id.startsWith('r.coating.')&&g.researchVisible(r.id))).toEqual([])
      expect(g.isUnlocked('tool','paint')).toBe(false)
    }
    g.state.ward=4;g.invalidate()
    expect(g.researchVisible('r.coating.entry')).toBe(false)
    g.state.research.push('r.sub.curve');g.invalidate()
    expect(g.researchVisible('r.coating.entry')).toBe(true)
    expect(g.researchReady('r.coating.entry')).toBe(false)
    g.state.research.push('r.spiral');g.invalidate()
    expect(g.researchReady('r.coating.entry')).toBe(true)
    expect(g.research('r.coating.entry')).toBe(false)
    expect(paintContext(g.state)).toBeUndefined()
    expect(g.hasResearch('r.dimension.entry')).toBe(false)
  })
  it('opens basic colors after paid entry and keeps advanced studies hidden until their milestones', () => {
    const g = graduate(); expect(g.research('r.coating.entry')).toBe(true)
    expect(g.isUnlocked('tool','paint')).toBe(true)
    expect(paintContext(g.state)?.colors).toEqual(['fire'])
    expect(g.researchReady('r.coating.color.aether')).toBe(false)
    g.state.research.push('r.pent');g.invalidate()
    expect(g.research('r.coating.color.aether')).toBe(true)
    for (const e of ['wind', 'water', 'earth']) expect(g.research('r.coating.color.' + e)).toBe(true)
    expect(paintContext(g.state)?.colors).toHaveLength(5)
    for (const id of ['law.fusionRegion','law.boundary','law.reference','law.symmetry','law.ampCapacity','law.ampFollow','color.magma']) {
      expect(g.researchVisible('r.coating.'+id),id).toBe(false)
      expect(g.researchReady('r.coating.'+id),id).toBe(false)
    }
    expect(g.researchReady('r.dimension.entry')).toBe(true)
  })
  it('starts at two refinement levels and grows only with the named construction milestones', () => {
    const g = graduate();g.state.ward=4;g.state.flags.ending=0;g.invalidate();g.research('r.coating.entry')
    expect(g.researchN('r.coating.refine.core')).toBe(2)
    expect(g.research('r.coating.refine.core')).toBe(false)
    expect(g.researchReady('r.coating.capacity')).toBe(false)
    g.state.ward=6;g.invalidate()
    expect(g.researchLimit('r.coating.refine.core')).toBe(2)
    expect(paintContext(g.state)?.budget).toBe(8)
    for (let stage=2;stage<=6;stage++) {
      g.state.research.push(PLANAR_PAINT_STAGES[stage-1]);g.invalidate()
      expect(planarPaintGrade(g.state)).toBe(stage)
      expect(g.researchN('r.coating.refine.core')).toBe(2)
      expect(g.researchN('r.coating.capacity')).toBe(1)
      expect(g.researchLimit('r.coating.refine.core')).toBe(stage*2)
      expect(paintContext(g.state)?.budget).toBe([8,12,18,26,36,48][stage-1])
    }
    expect(paintContext(g.state)?.budget).toBe(48)
    g.state.flags.ending=1;g.invalidate()
    expect(paintContext(g.state,3)?.budget).toBe(8)
    expect(paintContext(g.state,3)?.levels.core).toBe(2)
    g.state.research.push('r.dimension.compound');g.invalidate()
    expect(paintGrade(g.state)).toBe(6)
    expect(paintContext(g.state,3)?.budget).toBe(48)
  })
  it('retains legacy caps once and never upgrades a new entry merely by reloading', () => {
    const g = graduate();g.state.flags.ending=0;g.research('r.coating.entry')
    g.researchN('r.coating.refine.core')
    const fresh=deserialize(serialize(g.state))
    expect(planarPaintGrade(fresh)).toBe(1)
    expect(fresh.flags['coating.legacyGrade']).toBeUndefined()
    const old=JSON.parse(serialize(g.state));old.ward=3;delete old.flags['fix.coatingEntry']
    old.research.push('r.coating.capacity');old.researchLv['r.coating.capacity']=2
    old.researchLv['r.coating.refine.core']=6
    const loaded=deserialize(JSON.stringify(old))
    expect(planarPaintGrade(loaded)).toBe(3)
    expect(paintContext(loaded)).toMatchObject({budget:18,grade:3,levels:{core:6}})
    expect(loaded.research).toEqual(old.research)
    expect(loaded.res).toEqual(g.state.res)
    loaded.ward=6
    expect(planarPaintGrade(deserialize(serialize(loaded)))).toBe(3)
    const unpaid=JSON.parse(serialize(new Game().state));delete unpaid.flags['fix.coatingEntry'];unpaid.ward=6
    const ready=deserialize(JSON.stringify(unpaid));ready.research.push('r.coating.entry')
    expect(planarPaintGrade(ready)).toBe(1)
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
    expect(caps.reduce((n, c) => n * (1 + c), 1)).toBeCloseTo(9)
    expect(paintCoefficient(ctx, 'core')).toBeCloseTo(1.95)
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
