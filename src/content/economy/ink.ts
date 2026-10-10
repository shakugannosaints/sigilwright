import { defineNodeType, defineResearch, defineResource, defineStat } from '../../core/registry'
import { inkColor } from '../../core/ink/pigment'
import { INK_IDS } from '../../core/ink/types'
import { INK_IDLE_RATE, solveInkDevice, solveInkSource } from '../../core/ink/production'

defineResource({ id: 'ink.raw', nameKey: 'res.ink.raw', glyph: '墨', color: '#D9D0E8', kind: 'currency', resetOn: 'never' })
for (const id of INK_IDS) defineResource({ id: `ink.${id}`, nameKey: `res.ink.${id}`, glyph: '墨', color: inkColor(id), kind: 'currency', resetOn: 'never' })
defineStat({ id: 'ink.raw.rate', base: INK_IDLE_RATE, nameKey: 'stat.ink.raw.rate' })
defineStat({ id: 'ink.raw.feed', base: 1, nameKey: 'rs.ink.extraction' })
defineStat({ id: 'ink.raw.diversity', base: 0, nameKey: 'rs.ink.extraction' })
defineStat({ id: 'ink.processing.mul', base: 1, nameKey: 'rs.ink.production' })
defineNodeType({ id: 'ink-source', nameKey: 'node.ink-source', descKey: 'node.ink-source.desc', icon: 'sub', usesSlot: false, unlock: 'ink.0',
  ports: () => [{ id: 'in', dir: 'in' }], solve: (_node, input, env) => solveInkSource(input, env) })
for (const [id, research] of [['ink-dyer', 'r.ink.foundation'], ['ink-mixer', 'r.ink.mixer']]) defineNodeType({
  id, nameKey: `node.${id}`, descKey: `node.${id}.desc`, icon: 'fusion', usesSlot: false, unlock: research,
  ports: () => [{ id: 'in', dir: 'in' }], solve: (_node, input) => solveInkDevice(input),
})
const study = (id: string, requires: string[], cost: Record<string, number | string>, col: number, row: number, levels = 1, growth = 1) => defineResearch({
  id: `r.ink.${id}`, branch: 'ink', tier: 1, visibleAfter: 'ink.0', requiresFlag: 'ink.0', requires: requires.map(r => `r.ink.${r}`),
  nameKey: `rs.ink.${id}`, descKey: `rs.ink.${id}.desc`, icon: id === 'mixer' ? 'fusion' : 'inscription', cost, col, row, levels, growth,
  unlocks: id === 'foundation' ? { nodes: ['ink-dyer'], tools: ['pigment'] } : id === 'mixer' ? { nodes: ['ink-mixer'] } : {},
  ...(id === 'extraction' ? { modsAt: (level: number) => [
    { stat: 'ink.raw.feed', op: 'mul' as const, value: 1 + .25 * level, source: 'r.ink.extraction' },
    { stat: 'ink.raw.diversity', op: 'add' as const, value: .025 * level, source: 'r.ink.extraction' },
  ] } : id === 'production' ? { modsAt: (level: number) => [
    { stat: 'ink.processing.mul', op: 'mul' as const, value: 1 + .25 * level, source: 'r.ink.production' },
  ] } : {}),
})
study('foundation', [], { mana: 10000, insight: 500 }, 0, 1)
for (const [i, id] of ['fire', 'earth', 'water', 'wind'].entries()) study(id, ['foundation'], { mana: 2e5 * (i + 1), [id]: 5000 }, 1, i)
study('extraction', ['foundation'], { mana: '1e8', insight: '1e5', 'ink.raw': 2 }, 2, 4, 16, 2)
study('efficiency', ['foundation'], { mana: '1e9', earth: '1e6', stardust: 100 }, 2, 0, 12, 20)
study('power', ['fire', 'water'], { mana: '1e10', fire: '1e7', water: '1e7', 'ink.fire': 1 }, 2, 1, 16, 100)
study('production', ['earth', 'wind'], { mana: '1e11', insight: '1e8', stardust: 1000 }, 2, 3, 12, 30)
study('mixer', ['fire', 'earth', 'water', 'wind'], { mana: '1e12', steam: '1e5', magma: '1e5', thunder: '1e5', dust: '1e5' }, 3, 2)
study('similar', ['mixer'], { mana: '1e16', aether: '1e9', stardust: '1e5', 'ink.steam': 2 }, 4, 1)
study('opposite', ['similar'], { mana: '1e20', aether: '1e11', crown: 100, 'ink.thunder': 2 }, 5, 1)
