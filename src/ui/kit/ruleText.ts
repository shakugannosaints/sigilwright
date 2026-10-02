import type { RuleDef } from '../../core/sigil/defs'
import type { AnalyzeContext, SigilAnalysis } from '../../core/sigil/types'
import { t } from '../../i18n'
import { game } from '../runtime'
import { statNameParts } from '../../core/economy/statName'
/** Player-facing name of a stat, including rule tunings. */
export function statName(id: string): string {
  const p = statNameParts(id)
  return p.rule ? t(p.key, { rule: t(p.rule) }) : t(p.key)
}

/** Live coefficients of a rule, rounded for display. */
export function ruleParams(rule: RuleDef, ctx: AnalyzeContext = game.ctx()): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(rule.params?.(ctx) ?? {})) out[k] = Number(v.toPrecision(3))
  return out
}

/** Rule description with its current coefficients filled in. */
export const ruleDesc = (rule: RuleDef, kind?: SigilAnalysis['kind'], ctx?: AnalyzeContext): string => t(
  rule.id === 'gl.lead' && kind ? kind === 'amplifier' ? 'rule.gl.lead.amp.desc' : 'rule.gl.lead.gen.desc' : rule.descKey,
  ruleParams(rule, ctx),
)
