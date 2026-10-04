import Decimal from 'break_eternity.js'
import { defineFamiliar, definePrestigeLayer, defineStar } from '../../core/registry'
import { Game } from '../../core/economy/game'
import { applyReset } from '../../core/economy/reset'
import { BAL } from './balance'

// Star positions are in a 1000 × 640 chart space.
defineStar({ id: 's.dawn', nameKey: 'star.dawn', descKey: 'star.dawn.desc', cost: 1, requires: [], x: 500, y: 520, mods: [{ stat: 'start.mana', op: 'add', value: 100, source: 's.dawn' }, { stat: 'output.mul', op: 'mul', value: 1.5, source: 's.dawn' }] })
defineStar({ id: 's.ward', nameKey: 'star.ward', descKey: 'star.ward.desc', cost: 2, requires: ['s.dawn'], x: 380, y: 450, mods: [{ stat: 'capacity', op: 'add', value: 2, source: 's.ward' }] })
defineStar({ id: 's.ink', nameKey: 'star.ink', descKey: 'star.ink.desc', cost: 3, requires: ['s.dawn'], x: 620, y: 450, grants: ['familiar.ink'], mods: [{ stat: 'output.mul', op: 'mul', value: 1.25, source: 's.ink' }] })
defineStar({ id: 's.k1', nameKey: 'star.k1', descKey: 'star.k1.desc', cost: 3, requires: ['s.ward'], x: 260, y: 380, mods: [{ stat: 'k', op: 'add', value: 0.05, source: 's.k1' }] })
defineStar({ id: 's.insight', nameKey: 'star.insight', descKey: 'star.insight.desc', cost: 4, requires: ['s.ward'], x: 400, y: 330, grants: ['familiar.insight'], mods: [{ stat: 'insight.mul', op: 'mul', value: 3, source: 's.insight' }] })
defineStar({ id: 's.condense', nameKey: 'star.condense', descKey: 'star.condense.desc', cost: 4, requires: ['s.ink'], x: 600, y: 330, grants: ['familiar.condense'], mods: [{ stat: 'condense.mul', op: 'mul', value: 2, source: 's.condense' }] })
defineStar({ id: 's.ring', nameKey: 'star.ring', descKey: 'star.ring.desc', cost: 6, requires: ['s.ink'], x: 740, y: 380, grants: ['familiar.capacity'], mods: [{ stat: 'condense.mul', op: 'mul', value: 1.5, source: 's.ring' }] })
defineStar({ id: 's.fine', nameKey: 'star.fine', descKey: 'star.fine.desc', cost: 6, requires: ['s.k1'], x: 170, y: 280, mods: [{ stat: 'precision', op: 'mul', value: 0.8, source: 's.fine' }] })
defineStar({ id: 's.night', nameKey: 'star.night', descKey: 'star.night.desc', cost: 5, requires: ['s.insight'], x: 330, y: 220, mods: [{ stat: 'offline.cap', op: 'add', value: 8, source: 's.night' }] })
defineStar({ id: 's.slot', nameKey: 'star.slot', descKey: 'star.slot.desc', cost: 8, requires: ['s.condense'], x: 680, y: 220, mods: [{ stat: 'slots', op: 'add', value: 1, source: 's.slot' }] })
defineStar({ id: 's.four', nameKey: 'star.four', descKey: 'star.four.desc', cost: 8, requires: ['s.slot', 's.ring'], x: 830, y: 250, mods: ['fire', 'earth', 'water', 'wind'].map(e => ({ stat: `${e}.mul`, op: 'mul' as const, value: 2, source: 's.four' })) })
defineStar({ id: 's.k2', nameKey: 'star.k2', descKey: 'star.k2.desc', cost: 8, requires: ['s.fine', 's.night'], x: 230, y: 140, mods: [{ stat: 'k', op: 'add', value: 0.05, source: 's.k2' }] })
defineStar({ id: 's.ember', nameKey: 'star.ember', descKey: 'star.ember.desc', cost: 10, requires: ['s.four'], x: 760, y: 120, mods: [{ stat: 'keep.ink', op: 'add', value: 0.25, source: 's.ember' }] })
defineStar({ id: 's.twelve', nameKey: 'star.twelve', descKey: 'star.twelve.desc', cost: 10, requires: ['s.k2'], x: 380, y: 90, mods: [{ stat: 'symCap', op: 'add', value: 4, source: 's.twelve' }] })
defineStar({ id: 's.echo', nameKey: 'star.echo', descKey: 'star.echo.desc', cost: 12, requires: ['s.twelve', 's.ember'], x: 580, y: 60, mods: [{ stat: 'stardust.mul', op: 'mul', value: 1.5, source: 's.echo' }] })

defineFamiliar({ id: 'fam.ink', nameKey: 'fam.ink', descKey: 'fam.ink.desc', upgrade: 'u.ink', grant: 'familiar.ink' })
defineFamiliar({ id: 'fam.capacity', nameKey: 'fam.capacity', descKey: 'fam.capacity.desc', upgrade: 'u.capacity', grant: 'familiar.capacity' })
defineFamiliar({ id: 'fam.condense', nameKey: 'fam.condense', descKey: 'fam.condense.desc', upgrade: 'u.condense', grant: 'familiar.condense' })
defineFamiliar({ id: 'fam.insight', nameKey: 'fam.insight', descKey: 'fam.insight.desc', upgrade: 'u.insight', grant: 'familiar.insight' })

export const REFORGE_THRESHOLD = new Decimal(BAL.reforge.threshold)
const reforgeThreshold = (s: { life: { reforges: number }; flags: Record<string, number> }) => s.life.reforges || s.flags['legacy.economy2'] ? REFORGE_THRESHOLD : new Decimal(BAL.reforge.firstThreshold)

definePrestigeLayer({
  id: 'reforge',
  nameKey: 'reforge.name',
  currency: 'stardust',
  threshold: BAL.reforge.threshold,
  thresholdForState: reforgeThreshold,
  canReset: s => s.run.manaTotal.gte(reforgeThreshold(s)),
  gain: (s, stats) => {
    if (s.run.manaTotal.lt(reforgeThreshold(s))) return new Decimal(0)
    return s.run.manaTotal.div(BAL.reforge.div).sqrt().mul(stats.getD('stardust.mul')).floor()
  },
  amountForGain: (s, stats, gain) => gain.div(stats.getD('stardust.mul')).pow(2).mul(BAL.reforge.div).max(reforgeThreshold(s)),
  apply: (s, stats) => applyReset(s, stats, 'reforge'),
})

// The inspiration altar joins the blueprint once the first mana is condensed.
Game.unlockChecks.push(g => {
  const s = g.state
  if (s.flags.altar || s.life.manaTotal.lt(BAL.altarUnlockMana)) return
  s.flags.altar = 1
  if (!s.blueprint.nodes.some(n => n.type === 'altar')) {
    const cond = s.blueprint.nodes.find(n => n.type === 'condenser')
    g.addNode('altar', cond?.x ?? 520, (cond?.y ?? 220) + 170)
  }
  g.invalidate('stats')
  g.bus.emit('unlock', { what: 'altar' })
})
