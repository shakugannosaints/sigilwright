import { R, defineFamiliar, defineResearch, defineUpgrade } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { CAPABILITIES } from '../../core/economy/reset'
import { mulPow, type Modifier } from '../../core/stats/stats'
import { mulText } from '../../core/math/format'
import { BAL } from './balance'

const P = BAL.progression
for (const course of P.courses) for (let level = 1; level <= course.count; level++) {
  const id = `r.course.${course.chapter}.${level}`
  const aether = P.courseAether[course.chapter as keyof typeof P.courseAether]
  defineResearch({ id, branch: 'system', tier: course.chapter, col: course.chapter * 2 + Math.floor((level - 1) / 4), row: 6 + (level - 1) % 4,
    nameKey: `rs.course.${course.chapter}.${level}`, descKey: `rs.course.${course.chapter}.desc`, icon: 'research',
    cost: { insight: course.base * course.growth ** (level - 1), ...(aether ? { aether: aether.base * aether.growth ** (level - 1) } : {}) },
    requires: level === 1 ? [course.requires] : [`r.course.${course.chapter}.${level - 1}`],
    requiresFlag: course.chapter === 4 && level === 4 ? 'milestone.unity' : undefined,
    unlocks: {}, mods: [{ stat: 'output.mul', op: 'mul', value: P.courseOutput, source: id },
      ...(course.chapter >= 3 ? [{ stat: 'aether.mul', op: 'mul' as const, value: 2, source: id }] : []),
      ...(course.chapter >= 4 ? [{ stat: 'seal.mul', op: 'mul' as const, value: P.courseSeal, source: id }] : [])],
  })
}
Game.wardRequirementHooks.push((g, nextTier) => {
  const course = P.courses.find(c => c.chapter === nextTier - 1)
  if (!course) return []
  const done = Array.from({ length: course.count }, (_, i) => g.hasResearch(`r.course.${course.chapter}.${i + 1}`)).filter(Boolean).length
  return [{ key: 'ward.req.course', params: { n: course.count }, progress: done / course.count, ok: done === course.count }]
})
Game.unlockChecks.push(g => { if (g.state.life.unities > 0) g.state.flags['milestone.unity'] = 1 })
for (const [group, currency, tree] of [['crown', 'crown', P.crown], ['law', 'seal', P.law]] as const) {
  for (const [key, d] of Object.entries(tree)) {
    const stat = group === 'crown' ? { force: 'output.mul', dust: 'stardust.mul', yield: 'crown.mul' }[key] : { force: 'output.mul', crown: 'crown.mul', aether: 'aether.mul' }[key]
    const id = `u.${group}.${key}`
    defineUpgrade({ id, nameKey: `up.${group}.${key}`, descKey: `up.${group}.${key}.desc`, icon: key === 'force' ? 'ink' : currency,
      group, currency, baseCost: d.base, growth: d.growth, bands: P.bands, order: 80 + (key === 'force' ? 0 : 1),
      visible: s => group === 'crown' ? s.life.ascensions > 0 : s.life.unities > 0,
      mods: L => mulPow(stat!, d.effect, L, id), show: L => ({ cur: mulText(d.effect, L), next: mulText(d.effect, L + 1) }),
    })
  }
}

Game.modHooks.push(g => {
  const s = g.state, mods: Modifier[] = [
    { stat: 'output.mul', op: 'mul', value: P.output[Math.min(5, s.ward - 1)], source: `ward.${s.ward}` },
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

defineFamiliar({ id: 'fam.ascend', grant: 'familiar.ascend', nameKey: 'fam.ascend', descKey: 'fam.ascend.desc',
  nextIn: g => g.nextPrestigeTime('ascend'),
  pauseReason: g => g.automationProtected('ascend') ? 'fam.target.pause' : undefined,
  act: g => { const target = g.prestigeTarget('ascend'); if (target) g.buyUpgrade(target); if (g.automaticResetReady('ascend')) g.ascend() },
})

defineFamiliar({ id: 'fam.forge', grant: 'familiar.forge', nameKey: 'fam.forge', descKey: 'fam.forge.desc',
  nextIn: g => g.nextPurchaseTime('forge'),
  act: g => {
    for (let pass = 0; pass < 60; pass++) {
      const ready = R.upgrades.all().filter(u => u.group === 'forge' && u.visible(g.state) && !g.upgradeMaxed(u.id)
        && g.canAutomatePurchase({ [u.currency]: g.upgradeCost(u.id) }, u.id))
        .sort((a, b) => g.upgradeCost(a.id).cmp(g.upgradeCost(b.id)))
      if (!ready.length || !g.buyUpgrade(ready[0].id, true)) break
    }
  },
})

defineFamiliar({ id: 'fam.chart', grant: 'familiar.chart', nameKey: 'fam.chart', descKey: 'fam.chart.desc',
  nextIn: g => g.nextChartTime(),
  act: g => {
    for (const id of [...g.state.starHistory].sort((a, b) => (R.stars.get(a)?.cost ?? Infinity) - (R.stars.get(b)?.cost ?? Infinity)))
      if (g.starCurrency(id) === 'stardust' && g.starReady(id)) g.lightStar(id)
  },
})
defineFamiliar({ id: 'fam.unity', grant: 'familiar.unity', nameKey: 'fam.unity', descKey: 'fam.unity.desc',
  nextIn: g => g.nextPrestigeTime('unity'),
  pauseReason: g => g.automationProtected('unity') ? 'fam.target.pause' : undefined,
  act: g => { const target = g.prestigeTarget('unity'); if (target) g.buyUpgrade(target); if (g.automaticResetReady('unity')) g.unify() },
})
