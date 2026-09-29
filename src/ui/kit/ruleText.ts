import type { RuleDef } from '../../core/sigil/defs'
import { t } from '../../i18n'
import { game } from '../runtime'

/** Live coefficients of a rule, rounded for display. */
export function ruleParams(rule: RuleDef): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(rule.params?.(game.ctx()) ?? {})) out[k] = Number(v.toPrecision(3))
  return out
}

/** Rule description with its current coefficients filled in. */
export const ruleDesc = (rule: RuleDef): string => t(rule.descKey, ruleParams(rule))
