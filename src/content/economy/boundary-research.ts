import { defineResearch } from '../../core/registry'
import { BAL } from './balance'

export const BOUNDARY_STUDIES = ['r.boundary.scale', 'r.boundary.precision', 'r.boundary.feedback', 'r.boundary.recursion', 'r.boundary.anchor'] as const

const names = ['scale', 'precision', 'feedback', 'recursion', 'anchor'] as const
for (const [i, id] of BOUNDARY_STUDIES.entries()) defineResearch({
  disabled: true,
  id, branch: 'boundary', tier: 6, visibleAfter: 'ending', requiresFlag: 'ending',
  nameKey: `rs.boundary.${names[i]}`, descKey: `rs.boundary.${names[i]}.desc`,
  icon: i < 2 ? 'precision' : 'sub', cost: BAL.boundaryResearch[names[i]],
  requires: i ? [BOUNDARY_STUDIES[i - 1]] : ['r.sub.full'], unlocks: {}, col: i, row: 0,
  mods: i === 0 ? [{ stat: 'precision', op: 'mul', value: .1, source: id }]
    : i === 1 ? [{ stat: 'precision', op: 'mul', value: 0, source: id }]
      : i === 2 ? [{ stat: 'tune.core.sub.eff', op: 'mul', value: 1 / .3 ** 2, source: id }]
        : [],
})
