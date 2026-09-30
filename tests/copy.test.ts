import { describe, expect, it } from 'vitest'
import '../src/content'
import zh from '../src/i18n/zh-CN.json'
import { R } from '../src/core/registry'
import { statNameParts } from '../src/core/economy/statName'
import { tidyNums } from '../src/core/math/format'

const dict = zh as Record<string, string>

describe('player-facing stat names', () => {
  it('every displayed stat and every rule tuning has a name', () => {
    const stats = new Set<string>()
    for (const u of R.upgrades.all()) for (const L of [1, 5]) for (const m of u.mods(L)) stats.add(m.stat)
    for (const r of R.research.all()) for (const L of [1, 3]) for (const m of r.modsAt?.(L) ?? []) stats.add(m.stat)
    for (const s of R.stars.all()) for (const m of s.mods ?? []) stats.add(m.stat)
    for (const tr of R.trials.all()) stats.add(tr.reward.stat)
    const missing: string[] = []
    // stat names are shown on trial rewards; every rule tuning must also read as a game term
    const shown = [...stats].filter(id => id.startsWith('tune.') || R.trials.all().some(tr => tr.reward.stat === id))
    for (const id of shown) {
      const p = statNameParts(id)
      if (!dict[p.key] || (p.rule && !dict[p.rule])) missing.push(id)
    }
    expect(missing).toEqual([])
    expect(stats.has('tune.core.sub.eff')).toBe(true)
  })
})

describe('tidyNums', () => {
  it('reformats long numbers and JS exponent strings', () => {
    expect(tidyNums('×1880000000000 → ×2250000000000', 'scientific')).toBe('×1.88e12 → ×2.25e12')
    expect(tidyNums('×8.49e+32', 'scientific')).toBe('×8.49e32')
    expect(tidyNums('×1.5 → ×2', 'standard')).toBe('×1.5 → ×2')
    expect(tidyNums('+24', 'standard')).toBe('+24')
  })
})
