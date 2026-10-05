import { R, defineResearch, defineStat } from '../../core/registry'
import { Game } from '../../core/economy/game'
import type { WardRequirement } from '../../core/economy/types'
import { modValue, type Modifier } from '../../core/stats/stats'
import { BAL } from './balance'

defineStat({ id: 'amp.chain', base: 1, nameKey: 'stat.amp.chain' })
for (const node of BAL.v7.chain) defineResearch({
  id: `r.amp.${node.depth}`, tier: node.tier, branch: 'system', col: node.depth + 3, row: 8,
  nameKey: `rs.amp.${node.depth}`, descKey: node.depth === 16 ? 'rs.amp.final.desc' : 'rs.amp.depth.desc', icon: 'amplifier', cost: node.cost,
  requires: [...(node.depth > 2 ? [`r.amp.${node.depth - 1}`] : []), ...node.requires],
  requiresFlag: node.flag || undefined, unlocks: {},
  mods: node.depth === 16 ? [{ stat: 'slots', op: 'add', value: 1, source: 'r.amp.16' }] : [],
  show: () => ({ cur: `${node.depth - 1}`, next: `${node.depth}` }),
})
for (const [i, node] of BAL.v7.workshop.entries()) defineResearch({
  ...node, tier: 2, branch: 'system', col: 5 + Math.floor(i / 2), row: 6 + i % 2,
  nameKey: `rs.${node.id.slice(2)}`, descKey: `rs.${node.id.slice(2)}.desc`, icon: 'research',
  requiresFlag: node.flag || undefined, unlocks: {},
})

Game.modHooks.push(g => {
  let depth = Math.max(1, g.state.flags['legacy.ampChain'] ?? 1)
  for (const node of BAL.v7.chain) if (g.hasResearch(`r.amp.${node.depth}`)) depth = Math.max(depth, node.depth)
  const count = BAL.v7.workshop.filter(n => g.hasResearch(n.id)).length
  // Obsolete receipts still supply their exact paid effects. New engineering
  // supplements those rights instead of rewarding the same work twice.
  let paidCapacity = 0, paidLog = 0
  for (const id of g.state.research.filter(id => id.startsWith('r.course.2.'))) {
    for (const m of R.research.must(id).modsAt?.(g.researchLevel(id)) ?? []) {
      if (m.stat === 'capacity' && m.op === 'add') paidCapacity += modValue(m).toNumber()
      if (m.stat === 'output.mul' && m.op === 'mul') paidLog += modValue(m).log10().toNumber()
    }
  }
  const mods: Modifier[] = [
    { stat: 'amp.chain', op: 'add', value: depth - 1, source: 'amplifier.progression' },
    { stat: 'capacity', op: 'add', value: Math.max(0, count * BAL.v7.workshopCapacity - paidCapacity), source: 'workshop.progression' },
    { stat: 'output.mul', op: 'mul', value: 10 ** Math.max(0, count * Math.log10(BAL.v7.workshopOutput) - paidLog), source: 'workshop.progression' },
  ]
  return mods
})

Game.unlockChecks.push(g => {
  const grant = (id: string, when: boolean) => { if (when) g.state.flags[id] = 1 }
  grant('milestone.reforge', g.state.life.reforges > 0)
  grant('milestone.ascend', g.state.life.ascensions > 0)
  grant('ability.composite', ['core.interstice', 'st.chamber', 'st.chain', 'gl.concord', 'dv.confluence']
    .some(id => g.state.rules[id] === 'mastered'))
  grant('ability.fusionInvestment', ['steam', 'magma', 'thunder', 'dust']
    .filter(id => (g.state.upgrades[`u.${id}`] ?? 0) > 0 || (g.state.flags[`rebuild.u.${id}`] ?? 0) > 0).length >= 2)
  grant('ability.crownInvestment', ['force', 'dust', 'yield']
    .some(id => (g.state.upgrades[`u.crown.${id}`] ?? 0) > 0 || (g.state.flags[`rebuild.u.crown.${id}`] ?? 0) > 0))
})

Game.wardRequirementHooks.push((g, next): WardRequirement[] => {
  if (next !== 3) return []
  const done = BAL.v7.workshop.filter(n => g.hasResearch(n.id)).length
  const invested = !!g.state.flags['ability.fusionInvestment'] || ['steam', 'magma', 'thunder', 'dust']
    .filter(id => (g.state.upgrades[`u.${id}`] ?? 0) > 0 || (g.state.flags[`rebuild.u.${id}`] ?? 0) > 0).length >= 2
  const crown = !!g.state.flags['ability.crownInvestment'] || ['force', 'dust', 'yield'].some(id => (g.state.upgrades[`u.crown.${id}`] ?? 0) > 0)
  return [
    { key: 'ward.req.workshop', params: { n: BAL.v7.workshop.length }, progress: done / BAL.v7.workshop.length, ok: done === BAL.v7.workshop.length },
    { key: 'ward.req.fusionInvestment', params: {}, progress: Number(invested), ok: invested },
    { key: 'ward.req.crownInvestment', params: {}, progress: Number(crown), ok: crown },
  ]
})
