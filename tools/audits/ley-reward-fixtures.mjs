/** Fixtures and bounded route search for the coefficient-only ley experiment. */
import { chainAssignments, evaluateChain } from './ley-density-rules.mjs'

export const growthStages = [
  { id: 'base', name: '基础', research: 0, rewrite: 0, stars: [] },
  { id: 'middle', name: '中段', research: 2, rewrite: 1, stars: [] },
  { id: 'full', name: '齐备', research: 5, rewrite: 3, stars: ['tangent', 'orbit', 'junction'] },
]
export function applyGrowth(game, stage, registry) {
  game.state.research = game.state.research.filter(id => id !== 'r.d.ley.spellcraft')
  for (const id of ['r.ley.tangent', 'r.ley.orbit', 'r.ley.junction']) if (!game.state.research.includes(id)) game.state.research.push(id)
  if (stage.research) game.state.research.push('r.d.ley.spellcraft')
  game.state.researchLv['r.d.ley.spellcraft'] = stage.research
  game.state.upgrades['rw.spellcraft'] = stage.rewrite
  game.state.stars = game.state.stars.filter(id => !id.startsWith('s5.spellcraft.'))
  game.state.stars.push(...stage.stars.map(id => `s5.spellcraft.${id}`))
  for (const named of registry.leyNamed.all()) game.state.flags[`ley.${named.id}`] = 1
  game.invalidate()
}
export function coefficientsFor(spellcraft) {
  return { line: 1.4, ratio: .8, cross: 1,
    ...Object.fromEntries(['tangent', 'orbit', 'junction'].map(f => [f, spellcraft.strength * spellcraft.familyStrength[f]])) }
}
export const inputCases = amp => [
  { id: 'actual', x: amp.sourceRatio }, { id: 'low', x: 1e-36 },
  { id: 'capacity', x: 1 }, { id: 'saturated', x: 1e6 },
]
export const sampleDepths = size => [...new Set([1, 2, 4, 8, 16].map(n => Math.min(n, size - 1)))]
export const allDepths = size => Array.from({ length: size - 1 }, (_, i) => i + 1)
export const range = xs => [Math.min(...xs), Math.max(...xs)]
export function bestRoute(mul, profile, amp, depth, x) {
  let best
  for (const plan of chainAssignments(mul, depth)) {
    const value = evaluateChain(mul, plan, x, profile, amp)
    if (!best || value > best.value) best = { ...plan, value }
  }
  return best
}
export function bestLayout(layouts, profile, amp, depth, x, variant) {
  let best
  for (const layout of layouts) {
    const plan = bestRoute(layout.analysis[profile.id][variant].mul, profile, amp, depth, x)
    if (!best || plan.value > best.value) best = { layout: layout.id, ...plan }
  }
  return best
}
