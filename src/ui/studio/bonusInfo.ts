import { R } from '../../core/registry'
import type { SigilAnalysis } from '../../core/sigil/types'
import { hasKey, t } from '../../i18n'

/** Resolve modifier provenance through content, including state-derived rewards. */
export function bonusSourceName(id: string): string {
  if (id === 'sub.progression') return '子阵能力与作品成果'
  if (id.startsWith('mastery.')) return `${bonusSourceName(id.slice(8))} · 掌握奖励`
  const def = R.upgrades.get(id) ?? R.research.get(id) ?? R.stars.get(id) ?? R.named.get(id) ?? R.trials.get(id) ?? R.leyNamed.get(id)
  const key = `studio.bonuses.source.${id}`
  return def ? t(def.nameKey) : hasKey(key) ? t(key) : t('studio.bonuses.source.other')
}

/** Tier-gated bonuses are listed even before the analyzer can evaluate them. */
export function gatedBonusRules(a: SigilAnalysis, tier: number) {
  return R.rules.all().filter(r => (r.tier ?? 1) > 1 && r.phase !== 'core' && r.phase !== 'inscription')
    .sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1) || a.order - b.order)
    .map(rule => ({ rule, locked: (rule.tier ?? 1) > tier, active: a.lines.some(l => l.rule === rule.id && l.active) }))
}
