import { defineResearch } from '../../core/registry'
import type { ResearchDef } from '../../core/economy/types'

const studies: (Pick<ResearchDef, 'cost' | 'requires' | 'unlocks' | 'requiresFlag'> & { id: string })[] = [
  { id: 'input', cost: {}, requires: [], unlocks: { prims: ['sequence'], rules: ['core.family', 'st.response'] } },
  { id: 'transfer', cost: { mana: 200, fire: 5 }, requires: ['r.infinity.input'], requiresFlag: 'infinity.response', unlocks: { constructs: ['advance'] } },
  { id: 'limit', cost: { mana: 2000, fire: 20, earth: 10, stardust: 2 }, requires: ['r.infinity.transfer'], requiresFlag: 'infinity.feedback', unlocks: { prims: ['limit'] } },
  { id: 'solutions', cost: { mana: 20000, water: 30, wind: 30, crown: 1 }, requires: ['r.infinity.limit'], requiresFlag: 'infinity.limit', unlocks: { tools: ['family.solutions'] } },
]
for (const [col, study] of studies.entries()) defineResearch({
  ...study, id: `r.infinity.${study.id}`, branch: 'infinity', tier: 1, visibleAfter: 'infinity.rank',
  nameKey: `rs.infinity.${study.id}`, descKey: `rs.infinity.${study.id}.desc`, icon: 'sub',
  col, row: 0, requiresFlag: 'requiresFlag' in study ? study.requiresFlag : 'infinity.rank',
})
