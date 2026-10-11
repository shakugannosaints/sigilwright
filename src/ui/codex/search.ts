import { R } from '../../core/registry'
import type { Game } from '../../core/economy/game'
import { t } from '../../i18n'
import { ruleDesc } from '../kit/ruleText'
import type { SearchItem } from '../kit/PageSearch'
import { researchExplanationAvailable, ruleRevealed } from '../kit/contentVisibility'

export function ruleKnown(g: Game, id: string): boolean {
  const r = R.rules.must(id)
  return (g.state.rules[id] ?? 'unknown') !== 'unknown' || r.discovery !== 'explore'
}

/** Unknown is an internal state shared by progression locks and exploration. */
export function ruleStateKey(g: Game, id: string): string {
  const state = g.state.rules[id] ?? 'unknown'
  if (state !== 'unknown') return `codex.state.${state}`
  return ruleKnown(g, id) ? 'codex.state.locked' : 'codex.state.unknown'
}

/** Match the public codex entries, including visible but unaffordable research. */
export function codexSearchItems(g: Game, tab: string, showResearch: (id: string) => void, showRule: (id: string) => void): SearchItem[] {
  if (tab === 'research' || tab === 'ink') return R.research.all().filter(r => !r.disabled && !r.retired && (r.branch === 'ink') === (tab === 'ink') && (g.researchVisible(r.id) || g.researchDiscovered(r.id))).map(r => ({
    id: `research:${r.id}`, label: t(r.nameKey), detail: t(`codex.branch.${r.branch}`),
    text: researchExplanationAvailable(g, r.id) ? [t(r.descKey),
      ...(r.unlocks.prims ?? []).map(id => t(R.primitives.must(id).nameKey)),
      ...(r.unlocks.constructs ?? []).map(id => t(R.constructs.must(id).nameKey)),
      ...(r.unlocks.rules ?? []).map(id => t(R.rules.must(id).nameKey)),
      ...R.rules.all().filter(rule => rule.research === r.id).map(rule => t(rule.nameKey)),
      ...(r.unlocks.nodes ?? []).map(id => t(R.nodes.must(id).nameKey)),
      ...(r.unlocks.tools ?? []).map(id => t(`tool.${id}`)),
    ].join(' ') : t('codex.description.locked'), select: () => showResearch(r.id),
  }))
  if (tab === 'named') return [
    ...R.named.all().filter(n => g.namedDiscovered(n.id) || g.namedCollected(n.id)).map(n => ({
      id: `named:${n.id}`, label: t(n.nameKey), detail: t(g.namedCollected(n.id) ? 'named.collection.collected' : g.canCollectNamed(n.id) ? 'named.collection.ready' : 'named.collection.locked'),
      text: t(n.flavorKey), select: () => showResearch(n.id),
    })),
    ...R.leyNamed.all().filter(n => g.namedDiscovered(n.id, true) || g.namedCollected(n.id, true)).map(n => ({
      id: `ley:${n.id}`, label: t(n.nameKey), detail: t(g.namedCollected(n.id, true) ? 'named.collection.collected' : g.canCollectNamed(n.id, true) ? 'named.collection.ready' : 'named.collection.locked'),
      text: t(n.flavorKey ?? n.nameKey), select: () => showResearch(`ley:${n.id}`),
    })),
  ]
  if (tab === 'rules') return R.rules.all().filter(r => r.id !== 'ld.settle' && ruleRevealed(g, r.id)).map(r => ({
    id: `rule:${r.id}`, label: t(r.nameKey), detail: t(`studio.phase.${r.phase}`), text: ruleDesc(r), select: () => showRule(r.id),
  }))
  return []
}
