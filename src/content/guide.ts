import Decimal from 'break_eternity.js'
import { defineGuideStep, R } from '../core/registry'
import type { GuideCtx } from '../core/guide/types'
import { BAL } from './economy/balance'

// Onboarding guide: one full first loop, from the first stroke to the first star.
// Each step completes on a persistent fact of the save, so players who move
// ahead on their own skip the steps they have already covered.

const designs = (c: GuideCtx) => c.game.state.designOrder.length
const anyDesignHas = (c: GuideCtx, rule: string) =>
  c.game.state.designOrder.some(id => c.game.analysisFor(id)?.cores.some(k => k.muls.some(m => m.rule === rule)))
const upgradesBought = (c: GuideCtx) => Object.values(c.game.state.upgrades).some(L => L > 0)
const num = (d: { toNumber(): number }) => d.toNumber()

let order = 0
const next = () => (order += 10)

defineGuideStep({
  id: 'g.draw', order: next(), stage: 1, view: 'studio', goalKey: 'guide.draw',
  done: c => c.studio.shapes > 0 || designs(c) > 0,
  tip: () => ({ anchor: 'toolbar', key: 'guide.tip.draw', placement: 'right' }),
})

defineGuideStep({
  id: 'g.undo', order: next(), stage: 1, view: 'studio', goalKey: 'guide.undo', ack: true,
  done: c => c.fact('ack:g.undo') || c.fact('undo') || c.fact('handle') || designs(c) > 0,
  tip: () => ({ anchor: 'undo', key: 'guide.tip.undo', placement: 'bottom' }),
})

defineGuideStep({
  id: 'g.core', order: next(), stage: 1, view: 'studio', goalKey: 'guide.core',
  done: c => c.studio.hasCore || designs(c) > 0,
  tip: () => ({ anchor: 'tool-tri', key: 'guide.tip.core', placement: 'right' }),
})

defineGuideStep({
  id: 'g.circum', order: next(), stage: 1, view: 'studio', goalKey: 'guide.circum',
  done: c => c.studio.hasCircum || anyDesignHas(c, 'st.circum'),
  tip: c => c.studio.triSelected
    ? { anchor: 'act-circumcircle', key: 'guide.tip.circum', placement: 'top' }
    : { anchor: 'tool-select', key: 'guide.tip.circum.select', placement: 'right' },
})

defineGuideStep({
  id: 'g.save', order: next(), stage: 1, milestone: true, view: 'studio', goalKey: 'guide.save',
  done: c => designs(c) > 0,
  tip: () => ({ anchor: 'save', key: 'guide.tip.save', placement: 'bottom' }),
})

defineGuideStep({
  id: 'g.bp', order: next(), stage: 2, view: 'blueprint', goalKey: 'guide.bp',
  done: c => c.view === 'blueprint' || c.game.state.research.length > 0,
})

defineGuideStep({
  id: 'g.place', order: next(), stage: 2, view: 'blueprint', goalKey: 'guide.place',
  done: c => c.game.state.blueprint.nodes.some(n => n.type === 'sigil') || c.game.state.research.length > 0,
  tip: () => ({ anchor: 'lib-first', key: 'guide.tip.place', placement: 'right' }),
})
defineGuideStep({
  id: 'g.storage', order: next(), stage: 2, view: 'blueprint', goalKey: 'guide.storage', ack: true,
  done: c => c.fact('ack:g.storage') || upgradesBought(c),
  tip: () => ({ anchor: 'stored-elements', key: 'guide.tip.storage', placement: 'bottom' }),
})

defineGuideStep({
  id: 'g.flow', order: next(), stage: 2, view: 'blueprint', goalKey: 'guide.flow', ack: true,
  done: c => c.game.rate('mana').gt(0) && (c.fact('ack:g.flow') || upgradesBought(c)),
  tip: c => c.game.rate('mana').gt(0)
    ? { anchor: 'node-condenser', key: 'guide.tip.flow', placement: 'bottom' }
    : { anchor: 'node-sigil', key: 'guide.tip.connect', placement: 'bottom', ack: false },
})

defineGuideStep({
  id: 'g.ink', order: next(), stage: 2, milestone: true, view: 'blueprint', goalKey: 'guide.ink',
  done: c => (c.game.state.upgrades['u.ink'] ?? 0) > 0,
  tip: () => ({ anchor: 'upg-u.ink', key: 'guide.tip.ink', placement: 'left' }),
  progress: c => ({ cur: num(c.game.state.res.mana), max: num(c.game.upgradeCost('u.ink')) }),
})

defineGuideStep({
  id: 'g.mana', order: next(), stage: 2, goalKey: 'guide.mana',
  done: c => !!c.game.state.flags.altar,
  progress: c => ({ cur: num(c.game.state.life.manaTotal), max: BAL.altarUnlockMana }),
})

defineGuideStep({
  id: 'g.addAltar', order: next(), stage: 3, view: 'blueprint', goalKey: 'guide.addAltar',
  done: c => c.game.state.blueprint.nodes.some(n => n.type === 'altar') || c.game.state.res.insight.gt(0) || c.game.state.research.length > 0,
  tip: c => c.fact('altar-palette')
    ? { anchor: 'add-altar', key: 'guide.tip.pickAltar', placement: 'right' }
    : { anchor: 'blueprint-canvas', key: 'guide.tip.addAltar', placement: 'bottom' },
})

defineGuideStep({
  id: 'g.altar', order: next(), stage: 3, view: 'blueprint', goalKey: 'guide.altar',
  done: c => c.game.state.res.insight.gt(0) || c.game.state.research.length > 0,
  tip: () => ({ anchor: 'node-altar', key: 'guide.tip.altar', placement: 'bottom' }),
})

defineGuideStep({
  id: 'g.edit', order: next(), stage: 3, view: 'blueprint', goalKey: 'guide.edit',
  done: c => c.fact('edit') || c.game.state.designOrder.some(id => (c.game.state.designs[id]?.rev ?? 1) > 1),
  tip: () => ({ anchor: 'node-sigil', key: 'guide.tip.edit', placement: 'bottom' }),
})
defineGuideStep({
  id: 'g.improve', order: next(), stage: 3, view: 'studio', goalKey: 'guide.improve',
  done: c => designs(c) > 1 || c.game.state.designOrder.some(id => (c.game.state.designs[id]?.rev ?? 1) > 1),
  tip: () => ({ anchor: 'analysis', key: 'guide.tip.improve', placement: 'left' }),
})

defineGuideStep({
  id: 'g.projects', order: next(), stage: 3, view: 'codex', goalKey: 'guide.projects',
  done: c => c.fact('projects-open') || c.game.state.research.length > 0,
  tip: () => ({ anchor: 'stage-projects', key: 'guide.tip.projects', placement: 'bottom' }),
})

defineGuideStep({
  id: 'g.research', order: next(), stage: 3, milestone: true, view: 'codex', goalKey: 'guide.research',
  done: c => c.game.state.research.length > 0,
  tip: () => ({ anchor: 'res-r.square', key: 'guide.tip.research', placement: 'right' }),
  progress: c => ({ cur: num(c.game.state.res.insight), max: BAL.research['r.square'].insight }),
})

defineGuideStep({
  id: 'g.grow', order: next(), stage: 4, goalKey: 'guide.grow',
  done: c => c.game.canReforge() || c.game.state.life.reforges > 0,
  progress: c => {
    const reforge = R.prestige.must('reforge')
    return { cur: num(c.game.state.run.manaTotal), max: num(new Decimal(reforge.thresholdForState?.(c.game.state) ?? reforge.threshold)) }
  },
})

defineGuideStep({
  id: 'g.reforge', order: next(), stage: 4, milestone: true, goalKey: 'guide.reforge',
  done: c => c.game.state.life.reforges > 0,
  tip: c => c.view === 'stars'
    ? { anchor: 'reforge-go', key: 'guide.tip.reforge.go', placement: 'top' }
    : { anchor: 'reforge', key: 'guide.tip.reforge', placement: 'bottom' },
})

defineGuideStep({
  id: 'g.star', order: next(), stage: 4, milestone: true, view: 'stars', goalKey: 'guide.star',
  done: c => c.game.state.stars.length > 0,
  tip: () => ({ anchor: 'star-s.dawn', key: 'guide.tip.star', placement: 'top' }),
})
