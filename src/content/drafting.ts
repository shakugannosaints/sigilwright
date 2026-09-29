import { R, defineSnapSet, defineUpgrade } from '../core/registry'
import { BAL } from './economy/balance'

// Angle-snap division sets. Angles are measured from 12 o'clock so every set
// contains the upright direction used by polygon and star vertices.
// Base: 45°. Each level of the dial upgrade adds the next set; 15° (the common
// factor of 15/30/45/60) closes the sequence.
const SETS: [id: string, divisions: number, label: string][] = [
  ['snap.45', 8, '45°'],
  ['snap.30', 12, '30°'],
  ['snap.36', 10, '36°'],
  ['snap.22', 16, '22.5°'],
  ['snap.51', 7, '51.4°'],
  ['snap.20', 18, '20°'],
  ['snap.15', 24, '15°'],
]

SETS.forEach(([id, divisions, label], level) =>
  defineSnapSet({ id, divisions, offset: 90, label, unlock: level === 0 ? null : { upgrade: 'u.dial', level } }))

const labelAt = (L: number) => R.snapSets.all().find(x => (x.unlock?.level ?? 0) === L)?.label ?? ''

defineUpgrade({
  id: 'u.dial', nameKey: 'up.dial', descKey: 'up.dial.desc', icon: 'dial', group: 'workshop', currency: 'mana',
  baseCost: BAL.up.dial.base, growth: BAL.up.dial.growth, max: BAL.up.dial.max, order: 50, keep: true,
  visible: s => s.designOrder.length > 0 || s.life.reforges > 0,
  mods: () => [],
  show: L => ({ cur: labelAt(L), next: labelAt(Math.min(L + 1, BAL.up.dial.max)) }),
})
