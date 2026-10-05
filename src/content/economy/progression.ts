import { R, defineFamiliar, defineResearch, defineUpgrade } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { CAPABILITIES } from '../../core/economy/reset'
import { mulPow, type Modifier } from '../../core/stats/stats'
import { mulText } from '../../core/math/format'
import { BAL } from './balance'
import Decimal from 'break_eternity.js'

const P = BAL.progression
Game.unityCrownBudgetShare = P.unityCrownBudgetShare
// Once paid, a production recipe can be rebuilt quickly after unity. New levels
// retain their complete price curve; geometric skills have their own retention.
for (const u of R.upgrades.all()) if (['workshop', 'element', 'forge', 'aether'].includes(u.group) && u.resetOn !== 'never')
  u.rebuildGrowth = P.investmentRebuildGrowth
// Each chapter reserves its actual column count; later chapters must not reuse
// the third column of a chapter with more than eight projects.
let courseCol = 2
for (const course of P.courses) {
  for (let level = 1; level <= course.count; level++) {
    const id = `r.course.${course.chapter}.${level}`
    const aether = P.courseAether[course.chapter as keyof typeof P.courseAether]
    defineResearch({ id, branch: 'system', tier: course.chapter, col: courseCol + Math.floor((level - 1) / 4), row: 6 + (level - 1) % 4,
      nameKey: `rs.course.${course.chapter}.${level}`, descKey: `rs.course.${course.chapter}.desc`, icon: 'research',
      cost: { insight: new Decimal(course.base).mul(Decimal.pow(course.growth, level - 1)), ...(aether ? { aether: new Decimal(aether.base).mul(Decimal.pow(aether.growth, level - 1)) } : {}) },
      requires: level === 1 ? [course.requires] : [`r.course.${course.chapter}.${level - 1}`],
      requiresLevels: level === 1 ? undefined : { [`r.course.${course.chapter}.${level - 1}`]: course.steps },
      levels: course.steps, growth: course.stepGrowth,
      requiresFlag: course.chapter === 4 && level === 4 ? 'milestone.unity' : undefined,
      unlocks: {}, modsAt: L => [
        ...mulPow('output.mul', P.courseOutput, L / course.steps, id),
        { stat: 'capacity', op: 'add' as const,
          value: Math.floor(L * BAL.v3.courseDrawingRewards[course.chapter - 1] / course.steps), source: id },
        ...(course.chapter >= 3 ? mulPow('aether.mul', 2, L / course.steps, id) : []),
        ...(course.chapter >= 4 ? mulPow('seal.mul', P.courseSeal, L / course.steps, id) : [])],
      show: L => ({ cur: mulText(P.courseOutput, L / course.steps), next: mulText(P.courseOutput, (L + 1) / course.steps) }),
    })
  }
  courseCol += Math.max(2, Math.ceil(course.count / 4))
}
Game.wardRequirementHooks.push((g, nextTier) => {
  const course = P.courses.find(c => c.chapter === nextTier - 1)
  if (!course || course.chapter >= 3) return []
  const done = Array.from({ length: course.count }, (_, i) => g.researchMaxed(`r.course.${course.chapter}.${i + 1}`)).filter(Boolean).length
  return [{ key: 'ward.req.course', params: { n: course.count }, progress: done / course.count, ok: done === course.count }]
})
Game.unlockChecks.push(g => { if (g.state.life.unities > 0) g.state.flags['milestone.unity'] = 1 })
for (const [group, currency, tree] of [['crown', 'crown', P.crown], ['law', 'seal', P.law]] as const) {
  for (const [key, d] of Object.entries(tree)) {
    const stat = group === 'crown' ? { force: 'output.mul', dust: 'stardust.mul', yield: 'crown.mul' }[key] : { force: 'output.mul', crown: 'crown.mul', aether: 'aether.mul' }[key]
    const id = `u.${group}.${key}`
    defineUpgrade({ id, nameKey: `up.${group}.${key}`, descKey: `up.${group}.${key}.desc`, icon: key === 'force' ? 'ink' : currency,
      group, currency, baseCost: d.base, growth: d.growth, bands: P.bands,
      ...(group === 'crown' ? { rebuildGrowth: P.crownRebuildGrowth } : {}), order: 80 + (key === 'force' ? 0 : 1),
      visible: s => group === 'crown' ? s.life.ascensions > 0 : s.life.unities > 0,
      mods: L => mulPow(stat!, d.effect, L, id), show: L => ({ cur: mulText(d.effect, L), next: mulText(d.effect, L + 1) }),
    })
  }
}

Game.modHooks.push(g => {
  const s = g.state, mods: Modifier[] = [
    { stat: 'output.mul', op: 'mul', value: Math.max(P.output[Math.min(5, s.ward - 1)], s.flags['legacy.chapterOutput'] ?? 0), source: `ward.${s.ward}` },
    { stat: 'aether.mul', op: 'mul', value: P.aether[Math.min(5, s.ward - 1)], source: `ward.${s.ward}` },
  ]
  if (s.life.unities > 0) mods.push(
    { stat: 'output.mul', op: 'mul', value: P.firstUnity.output, source: 'milestone.unity' },
    { stat: 'crown.mul', op: 'mul', value: P.firstUnity.crown, source: 'milestone.unity' },
  )
  for (const id of s.starHistory) if (!s.stars.includes(id)) mods.push(...(R.stars.get(id)?.mods ?? []).filter(m => CAPABILITIES.has(m.stat)))
  // Batch-friendly purchases have visible ten-level economic milestones, without touching geometry.
  for (const id of ['u.ink', 'u.condense', 'u.insight', 'f.fire']) {
    const level = s.upgrades[id] ?? 0, stat = id === 'u.condense' ? 'condense.mul' : id === 'u.insight' ? 'insight.mul' : 'output.mul'
    mods.push(...mulPow(stat, P.upgradeMilestone.effect, Math.floor(level / P.upgradeMilestone.every), `milestone.${id}`))
  }
  return mods
})

defineFamiliar({ id: 'fam.crown', grant: 'familiar.ascend', nameKey: 'fam.crown', descKey: 'fam.crown.desc',
  nextIn: g => g.nextPurchaseTime('crown'),
  pauseReason: g => g.automationProtected('ascend') ? 'fam.target.pause' : undefined,
  act: g => {
    for (const u of R.upgrades.all().filter(u => u.group === 'crown'))
      g.buyUpgradeN(u.id, Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)))
    for (const id of [...g.state.starHistory].sort((a, b) => g.starCost(a).cmp(g.starCost(b))))
      if (g.starCurrency(id) === 'crown' && g.starReady(id)) g.lightStar(id)
    if (!g.recoveryInvestmentsReady()) return
    const target = g.prestigeTarget('ascend')
    // Restore paid crown investments on the familiar clock, including the
    // dust/yield lanes needed by the next lower recovery. Prioritize the goal.
    for (let pass = 0; pass < 60; pass++) {
      const ready = R.upgrades.all().filter(u => u.group === 'crown' && u.visible(g.state) && !g.upgradeMaxed(u.id)
        && g.canAutomatePurchase({ crown: g.upgradeCost(u.id) }, u.id))
        .sort((a, b) => Number(b.id === target) - Number(a.id === target) || g.upgradeCost(a.id).cmp(g.upgradeCost(b.id)))
      if (!ready.length || !g.buyUpgrade(ready[0].id, true)) break
    }
  },
})

defineFamiliar({ id: 'fam.ascend', grant: 'familiar.ascend', nameKey: 'fam.ascend', descKey: 'fam.ascend.desc',
  nextIn: g => g.nextPrestigeTime('ascend'),
  pauseReason: g => g.automationProtected('ascend') ? 'fam.target.pause' : undefined,
  act: g => { if (g.automaticResetReady('ascend')) g.ascend() },
})

defineFamiliar({ id: 'fam.forge', grant: 'familiar.forge', nameKey: 'fam.forge', descKey: 'fam.forge.desc',
  nextIn: g => Math.min(g.nextPurchaseTime('forge'), g.nextForgeRecoveryTime()),
  act: g => {
    const rebuild = g.stardustRebuildCost()
    // A tiny positive ETA is still future income. Only settled Decimal funds
    // can pay the rebuild; treating nanoseconds as zero creates a reset storm.
    if ((g.state.life.ascensions > 0 || g.state.life.unities > 0) && rebuild.gt(g.state.res.stardust)
      && g.reforgeGain().add(g.state.res.stardust).gte(rebuild) && !g.automationProtected('reforge') && g.canReforge()) {
      g.reforge()
    }
    for (const u of R.upgrades.all().filter(u => u.group === 'forge' && u.visible(g.state)))
      g.buyUpgradeN(u.id, Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)))
    // The chart familiar runs after the forge. Reserve its entire learned chart
    // budget before buying new levels, otherwise every pulse repeats the reforge.
    for (let pass = 0; pass < 60; pass++) {
      const ready = R.upgrades.all().filter(u => u.group === 'forge' && u.visible(g.state) && !g.upgradeMaxed(u.id)
        && g.canAutomatePurchase({ [u.currency]: g.upgradeCost(u.id).add(u.currency === 'stardust' ? g.stardustRebuildCost() : 0) }, u.id))
        .sort((a, b) => g.upgradeCost(a.id).cmp(g.upgradeCost(b.id)))
      if (!ready.length || !g.buyUpgrade(ready[0].id, true)) break
    }
  },
})

defineFamiliar({ id: 'fam.chart', grant: 'familiar.chart', nameKey: 'fam.chart', descKey: 'fam.chart.desc',
  nextIn: g => g.nextChartTime(),
  act: g => {
    for (const id of [...g.state.starHistory].sort((a, b) => g.starCost(a).cmp(g.starCost(b))))
      if (g.starCurrency(id) === 'stardust' && g.starReady(id)) g.lightStar(id)
  },
})
defineFamiliar({ id: 'fam.unity', grant: 'familiar.unity', nameKey: 'fam.unity', descKey: 'fam.unity.desc',
  nextIn: g => g.nextPrestigeTime('unity'),
  pauseReason: g => g.automationProtected('unity') ? 'fam.target.pause' : undefined,
  act: g => {
    const targets = g.prestigeTargets('unity')
    if (g.state.res.seal.gte(g.prestigeTargetCost('unity'))) for (const target of targets) g.buyUpgrade(target)
    if (g.automaticResetReady('unity')) g.unify()
  },
})
