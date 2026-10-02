import { describe, expect, it } from 'vitest'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { R } from '../src/core/registry'
import { bonusSourceName, gatedBonusRules } from '../src/ui/studio/bonusInfo'

describe('editor bonus information', () => {
  const a = analyze(emptyDoc(), defaultContext())
  it('shows tier-gated rules that the analyzer omits before unlocking', () => {
    expect(a.lines.some(l => l.rule === 'st.chamber')).toBe(false)
    const row = gatedBonusRules(a, 1).find(r => r.rule.id === 'st.chamber')!
    expect(row.locked).toBe(true)
    expect(row.active).toBe(false)
    expect(gatedBonusRules(a, 2).find(r => r.rule.id === 'st.chamber')!.locked).toBe(false)
  })
  it('distinguishes satisfying the tier from an active geometric bonus', () => {
    const active = { ...a, lines: [{ rule: 'st.chamber', active: true } as typeof a.lines[number]] }
    expect(gatedBonusRules(active, 2).find(r => r.rule.id === 'st.chamber')!.active).toBe(true)
    expect(gatedBonusRules(a, 2).find(r => r.rule.id === 'st.chamber')!.active).toBe(false)
  })
  it('names registered and permanent sources without leaking internal IDs', () => {
    for (const registry of [R.upgrades, R.research, R.stars, R.named, R.trials]) {
      for (const def of registry.all()) expect(bonusSourceName(def.id)).not.toBe(def.id)
    }
    for (const id of ['seal', 'crown', 'album', 'future-source']) expect(bonusSourceName(id)).not.toContain(id)
  })
})
