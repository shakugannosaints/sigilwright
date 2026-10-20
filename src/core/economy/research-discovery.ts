import { R } from '../registry'
import type { ResearchDef } from './types'

/** Only a first unlock can earn an exploration discount. Graded entries opt in explicitly. */
export function discoverableResearch(id: string): ResearchDef | undefined {
  const research = R.research.get(id)
  if (!research || id==='r.coating.entry' || research.disabled || research.retired || research.branch === 'deepen'
    || (research.levels ?? 1) !== 1 && !research.discoverFirstLevel) return undefined
  const rules = research.unlocks.rules ?? []
  return rules.length || R.rules.all().some(rule => rule.research === id) ? research : undefined
}

/** Bind geometric evidence to its actual unlock, rather than every related research. */
export function discoveryResearchForRule(ruleId: string): ResearchDef[] {
  const rule = R.rules.get(ruleId)
  if (!rule || rule.discovery === 'start') return []
  return R.research.all().filter(research => (research.unlocks.rules?.includes(ruleId) || rule.research === research.id)
    && discoverableResearch(research.id))
}

export function researchDiscoveryRuleIds(id: string): string[] {
  const research = discoverableResearch(id)
  return research ? [...new Set([...(research.unlocks.rules ?? []), ...R.rules.all().filter(rule => rule.research === id).map(rule => rule.id)])] : []
}
