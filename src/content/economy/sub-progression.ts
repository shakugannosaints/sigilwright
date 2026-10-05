import { R, defineResearch } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { modValue, type Modifier } from '../../core/stats/stats'
import { BAL } from './balance'
import Decimal from 'break_eternity.js'

/** Old receipts stay registered for exact save compatibility, but no longer form a ladder. */
for (const r of R.research.all()) if ((r.tier ?? 1) >= 3 && (r.id.startsWith('r.course.') || r.id.startsWith('r.album.') || r.branch === 'deepen')) r.retired = true

for (const [i, node] of BAL.v6.subResearch.entries()) defineResearch({
  id: node.id, tier: node.tier, branch: 'system', nameKey: `rs.${node.id.slice(2)}`, descKey: `rs.${node.id.slice(2)}.desc`,
  icon: 'sub', cost: BAL.v6.researchCosts[node.id], requires: [...node.requires], unlocks: {},
  requiresFlag: node.flag || undefined, col: 9 + i, row: 6,
})
defineResearch({ id: 'r.sub.depth6', tier: 5, branch: 'system', nameKey: 'rs.sub.depth6', descKey: 'rs.sub.depth6.desc',
  icon: 'sub', cost: {}, requires: [], unlocks: {}, col: 14, row: 6, retired: true })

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
  if (own('r.sub.full') || g.state.flags['legacy.subFull']) add('sub.full', 1)
  const completed = reviews(g)
  add('amp.follow', Math.max(g.state.flags['legacy.ampFollow'] ?? 0,
    own('r.sub.follow4') ? BAL.v6.follow[3] : own('r.sub.follow3') ? BAL.v6.follow[2]
      : own('r.sub.follow2') ? BAL.v6.follow[1] : own('r.sub.follow') ? BAL.v6.follow[0] : 0))
  const transfer = BAL.v6.transfer[own('r.sub.flux') ? 'flux' : own('r.sub.curve') ? 'curve' : own('r.sub.bandwidth') ? 'bandwidth' : 'entry']
  add('sub.reference', Math.max(transfer.reference, g.state.flags['legacy.subReference'] ?? 0) - 100)
  add('sub.power', Math.max(transfer.power, g.state.flags['legacy.subPower'] ?? 0))
  add('sub.coupling', g.state.flags['legacy.subCoupling'] ? 4 : own('r.sub.inscription') ? 3 : own('r.sub.resonance') ? 2 : own('r.sub.structure') ? 1 : 0)
  if (own('r.sub.cycle')) add('sub.cycles', 1)
  let depth = Math.max(1, g.state.flags['legacy.subDepth'] ?? 1)
  for (const [id, level] of [['r.sub.depth2', 2], ['r.sub.depth3', 3], ['r.sub.cycle', 4], ['r.sub.depth5', 5]] as const)
    if (own(id)) depth = Math.max(depth, level)
  if (g.state.flags['ability.subLey']) depth = Math.max(depth, 6)
  if (completed >= 1) depth = Math.max(depth, 7)
  if (completed >= 3) depth = Math.max(depth, 8)
  if (completed >= 5) depth = Math.max(depth, 9)
  if (completed >= 6) depth = Math.max(depth, 10)
  if (completed >= 2) add('capacity', 20)
  if (completed >= 4) add('ins.slots', 6)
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
  // Ten genuine facilities and ten lines are available before the final layout.
  if (g.state.ward >= 5 && own('r.ley2')) { add('slots', 2); add('ley.lines', 2) }
  return mods
})

const certificateKeys = new WeakMap<Game, string>()
Game.unlockChecks.push(g => {
  if (!g.hasResearch('r.sub')) return
  let changed = false
  const grant = (id: string) => { if (!g.state.flags[id]) { g.state.flags[id] = 1; changed = true } }
  if (reviews(g) >= 2) grant('ability.subWorks2')
  const key = `${g.designsKey()}|${g.geometryContextKey()}|${g.hasResearch('r.sub.depth3')}|${g.state.life.unities > 0}`
  if (certificateKeys.get(g) !== key) {
    certificateKeys.set(g, key)
    const depth = (id: string, remaining: number, seen = new Set<string>()): boolean => {
      if (seen.has(id)) return false
      const d = g.state.designs[id]
      if (!d) return false
      if (!remaining) return g.productionShape(id)?.kind === 'generator'
      return d.doc.shapes.some(s => !s.guide && s.prim === 'sub' && depth(`d${s.p.did}`, remaining - 1, new Set([...seen, id])))
    }
    for (const id of g.state.designOrder) {
      const d = g.state.designs[id]
      if (!d || d.doc.shapes.some(s => !s.guide && !g.isUnlocked('prim', s.prim))) continue
      if (!g.state.flags['ability.subSource'] && depth(id, 1)) {
        const a = g.analysisFor(id)
        const useful = a?.cores.some(c => c.muls.some(m => ['st.incircle', 'st.harmony'].includes(m.rule) && m.mul > 1))
        if (useful && g.productionShape(id)?.economy?.total.gt(0)) grant('ability.subSource')
      }
      if (g.state.life.unities > 0 && g.hasResearch('r.sub.depth3') && !g.state.flags['ability.subThree'] && depth(id, 3)
        && g.productionShape(id)?.economy?.total.gt(0)) grant('ability.subThree')
    }
    if (g.state.ward >= 4 && g.bestCurveP() >= BAL.ch4.unity.designP) grant('ability.subCurve')
  }
  if (g.state.ward >= 5 && g.hasResearch('r.ley2') && (g.state.upgrades['rw.lens'] ?? 0) > 0 && !g.state.flags['ability.subLens']) {
    const lensRunning = g.leyOpen() && g.state.blueprint.nodes.some(n => g.activeSigilNodes().has(n.id)
      && n.design && g.productionShape(n.design)?.kind === 'amplifier' && (g.ley().mul[n.id] ?? 1) > 1
      && new Decimal(g.flow.nodes.get(n.id)?.info.in ?? 0).gt(0))
    if (lensRunning && g.ley().mean > 1 && g.leyPoints().some(p => p.gen)) {
      grant('ability.subLens')
    }
  }
  if (g.state.ward >= 5 && g.hasResearch('r.sub.depth5') && g.state.flags['ability.ley']) grant('ability.subLey')
  if (changed) g.invalidate('stats')
})

Game.wardRequirementHooks.push((g, next) => {
  const required = next === 4 ? ['r.sub.depth2'] : next === 5 ? ['r.sub.cycle'] : next === 6 ? ['r.sub.depth5'] : []
  return required.map(id => ({ key: 'ward.req.research', params: { name: R.research.must(id).nameKey }, progress: Number(g.hasResearch(id)), ok: g.hasResearch(id) }))
})
