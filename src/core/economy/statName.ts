import { R } from '../registry'

/**
 * Resolve the i18n key(s) that name a stat for players. Registered stats use
 * their own name; rule tunings (`tune.<rule>.<param>`) are named after the rule
 * they strengthen, so every modifier source reads as a real game term.
 */
export function statNameParts(id: string): { key: string; rule?: string } {
  const def = R.stats.get(id)
  if (def) return { key: def.nameKey ?? `stat.${id}` }
  if (id.startsWith('tune.')) {
    const parts = id.slice(5).split('.')
    for (let n = parts.length; n >= 1; n--) {
      const rid = parts.slice(0, n).join('.')
      const alt = rid.startsWith('rw.') ? `st.${rid.slice(3)}` : rid
      for (const cand of [rid, alt]) {
        const rule = R.rules.get(cand) ?? R.leyRules.get(cand)
        if (rule) return { key: 'stat.tune', rule: rule.nameKey }
      }
    }
  }
  return { key: id }
}
