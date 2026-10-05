import { R, defineResearch } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { modValue, type Modifier } from '../../core/stats/stats'
import { BAL } from './balance'
import Decimal from 'break_eternity.js'

/** Old receipts stay registered for exact save compatibility, but no longer form a ladder. */
for (const r of R.research.all()) if ((r.tier ?? 1) >= 3 && (r.id.startsWith('r.course.') || r.id.startsWith('r.album.') || r.branch === 'deepen')) r.retired = true

for (const [i, node] of BAL.v4.subResearch.entries()) defineResearch({
  id: node.id, tier: node.tier, branch: 'system', nameKey: `rs.${node.id.slice(2)}`, descKey: `rs.${node.id.slice(2)}.desc`,
  icon: 'sub', cost: { insight: node.insight, aether: node.aether }, requires: [...node.requires], unlocks: {},
  ...(node.depth === 5 ? { requiresFlag: 'milestone.unity' } : {}), col: 9 + i, row: 6,
})

// Depth is a permanent capability now. Old paid depth is migrated separately;
// the old star instead improves the material used by every economic layer.
R.stars.must('s3.depth').mods = [{ stat: 'tune.core.sub.eff', op: 'mul', value: 1.2, source: 's3.depth' }]
R.upgrades.must('a.depth').visible = () => false
R.upgrades.must('rw.depth').visible = () => false
for (const id of ['a.depth', 'rw.depth']) R.upgrades.must(id).levelCap = s => s.upgrades[id] ?? 0

const reviews = (g: Game) => Array.from({ length: 7 }, (_, i) => Number(!!g.state.flags[`album.${i}.3`])).reduce((a, b) => a + b, 0)
const stages = (g: Game) => Object.keys(g.state.flags).filter(k => /^album\.[0-6]\.[1-3]$/.test(k) && g.state.flags[k]).length
const paidBudget = (g: Game, chapter: number, stat = 'capacity') => g.state.research.reduce((sum, id) => {
  const r = R.research.get(id)
  if (!r?.retired || r.branch === 'deepen' || r.tier !== chapter) return sum
  return sum + (r.modsAt?.(g.researchLevel(id)) ?? []).filter(m => m.stat === stat && m.op === 'add').reduce((n, m) => n + modValue(m).toNumber(), 0)
}, 0)

Game.modHooks.push(g => {
  const mods: Modifier[] = [], own = (id: string) => g.hasResearch(id), source = 'sub.progression'
  const add = (stat: string, value: number) => { if (value) mods.push({ stat, op: 'add', value, source }) }
  if (own(BAL.v4.fullTransferResearch)) add('sub.full', 1)
  if (own('r.sub')) add('amp.follow', BAL.v4.amplifierFollow)
  if (own('r.sub.cycle')) add('sub.cycles', 1)
  let depth = Math.max(1, g.state.flags['legacy.subDepth'] ?? 1)
  for (const n of BAL.v4.subResearch) if (own(n.id)) depth = Math.max(depth, n.depth)
  if (g.state.flags['ability.subLey']) depth = Math.max(depth, 7)
  const completed = reviews(g)
  if (completed >= 2) depth = Math.max(depth, 8)
  if (completed >= 4) depth = Math.max(depth, 9)
  if (completed >= 6) depth = Math.max(depth, 10)
  add('sub.economicDepth', depth - 1)
  add('sub.depth', g.state.flags['legacy.subStarDepth'] ?? 0)

  // Full mastery replaces repeated deepening. Apply only the unowned remainder,
  // retaining exactly the old paid modifier and its source for migrated saves.
  for (const r of R.research.all()) if (r.retired && r.branch === 'deepen' && (r.tier ?? 1) <= g.state.ward) {
    const mastered = r.gateRule ? g.state.rules[r.gateRule] === 'mastered' : r.requires.every(own)
    if (!mastered) continue
    const paid = r.modsAt?.(g.researchLevel(r.id)) ?? []
    for (const m of r.modsAt?.(r.levels ?? 1) ?? []) {
      const previous = paid.find(p => p.stat === m.stat && p.op === m.op)
      mods.push({ ...m, value: m.op === 'mul' ? modValue(m).div(previous ? modValue(previous) : 1)
        : modValue(m).sub(previous ? modValue(previous) : 0), source: `mastery.${r.id}` })
    }
  }
  const budgets: [number, number][] = [
    [3, Number(own('r.sub')) * 8 + Number(own('r.sub.depth2')) * 6 + Number(own('r.sub.depth3')) * 6],
    [4, ['r.arc', 'r.rose', 'r.cycloid', 'r.spiral'].filter(own).length * 6],
    [5, (Number(own('r.ley')) + Number(own('r.ley2')) + Number((g.state.upgrades['rw.lines'] ?? 0) > 0) + Number((g.state.upgrades['rw.lens'] ?? 0) > 0)) * 24],
    [6, stages(g) * 2],
  ]
  for (const [chapter, total] of budgets) add('capacity', Math.max(0, total - paidBudget(g, chapter)))
  add('junctionCap', Math.max(0, stages(g) * 2 - paidBudget(g, 6, 'junctionCap')))
  return mods
})

Game.unlockChecks.push(g => {
  if (g.state.ward >= 5 && g.hasResearch('r.sub.depth6') && g.hasResearch('r.ley2')
    && (g.state.upgrades['rw.lines'] ?? 0) > 0 && (g.state.upgrades['rw.lens'] ?? 0) > 0 && !g.state.flags['ability.subLey']) {
    const lensRunning = g.leyOpen() && g.state.blueprint.nodes.some(n => g.activeSigilNodes().has(n.id)
      && n.design && g.productionShape(n.design)?.kind === 'amplifier' && (g.ley().mul[n.id] ?? 1) > 1
      && new Decimal(g.flow.nodes.get(n.id)?.info.in ?? 0).gt(0))
    if (lensRunning && g.ley().mean > 1 && g.leyPoints().some(p => p.gen)) {
      g.state.flags['ability.subLey'] = 1; g.invalidate()
    }
  }
})

Game.wardRequirementHooks.push((g, next) => {
  const required = next === 4 ? ['r.sub.depth3'] : next === 5 ? ['r.rose', 'r.cycloid', 'r.spiral', 'r.sub.depth5'] : []
  return required.map(id => ({ key: 'ward.req.research', params: { name: R.research.must(id).nameKey }, progress: Number(g.hasResearch(id)), ok: g.hasResearch(id) }))
})
