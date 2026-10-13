import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { serialize, deserialize } from '../src/core/save/save'
import { newState } from '../src/core/economy/state'
import { applyReset } from '../src/core/economy/reset'
import { capabilitiesFromResearch, hasSpatialAbility } from '../src/core/spatial/capabilities'
import { spatialPermissionIssues } from '../src/core/spatial/permissions'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { addSpatial } from '../src/core/spatial/ops'
import { EXTENDED_FUSED_ELEMENTS, TERNARY_ELEMENTS } from '../src/core/sigil/types'

describe('the independent dimension campaign', () => {
  it('does not infer drawing licences from an unrelated later main research', () => {
    const cap = capabilitiesFromResearch(['r.dimension.entry', 'r.dimension.solids'])
    expect(hasSpatialAbility(cap, 'sphere')).toBe(false)
    expect(hasSpatialAbility(cap, 'solid.cube')).toBe(true)
    expect(hasSpatialAbility(cap, 'solid.octahedron')).toBe(false)
    const doc = addSpatial(emptySpatialDoc(), 'solid', {x:0,y:0,z:0,r:.2}, {solid:'octahedron'})
    expect([...spatialPermissionIssues(doc, cap).values()]).toEqual(['r.dimension.octahedron'])
  })
  it('preserves paid old drawing and furnace rights exactly once without granting practices', () => {
    const state = newState(); state.schema = 15; delete state.flags['fix.dimensionChapters']
    state.research = ['r.dimension.entry','r.dimension.spheres','r.dimension.solids','r.dimension.ternary','r.dimension.compound']
    const first = deserialize(serialize(state)), second = deserialize(serialize(first))
    expect(second.research).toEqual(first.research)
    for (const ability of ['construct.sphereSphere','solid.octahedron','solid.icosahedron','solid.dodecahedron','ternaryDirect','ternaryMixed','array','symmetry'])
      expect(hasSpatialAbility(capabilitiesFromResearch(first.research),ability),ability).toBe(true)
    expect(first.dimensionProgress.practices).toEqual({})
  })
  it('keeps the new element wallets and construction progress through all ordinary resets', () => {
    for (const layer of ['reforge','ascend','unity'] as const) {
      const g = new Game(); g.state.dimensionProgress.practices.orientation = 12
      for (const e of [...EXTENDED_FUSED_ELEMENTS,...TERNARY_ELEMENTS]) g.state.res[e] = new Decimal(123)
      applyReset(g.state,g.stats,layer)
      expect(g.state.dimensionProgress.practices.orientation).toBe(12)
      for (const e of [...EXTENDED_FUSED_ELEMENTS,...TERNARY_ELEMENTS]) expect(g.state.res[e].eq(123),e).toBe(true)
    }
  })
  it('prices the first route to every new element using only preceding materials', () => {
    for (const key of ['binary','solids','ternary','ternaryDirect','ternaryMixed']) {
      const research = R.research.must('r.dimension.'+key)
      expect(Object.keys(research.cost).some(e => TERNARY_ELEMENTS.includes(e as never))).toBe(false)
    }
    expect(R.research.must('r.dimension.solids').unlocks.rules).toEqual(['core.space.tetrahedron','core.space.cube'])
  })
})
