import { R } from '../../core/registry'
import type { Game } from '../../core/economy/game'
import { canPaintTool } from '../../core/paint/progression'

/** A real observation reveals a law even when its paid unlock is still pending. */
export function ruleRevealed(g: Game, id: string): boolean {
  return (g.state.rules[id] ?? 'unknown') !== 'unknown' || R.rules.must(id).discovery === 'start'
}

// These hints require native geometry, unlike polygon outlines that can be discovered with segments.
const hintTools: Record<string, string[]> = {
  'core.sub': ['sub'], 'st.harmony': ['sub'], 'st.nest': ['sub'],
  'st.stream': ['arc'], 'st.width': ['arc'], 'st.petal': ['rose'],
  'st.lock': ['cycloid'], 'st.growth': ['spiral'], 'st.bindu': ['sub'],
}
export function ruleHintAvailable(g: Game, id: string): boolean {
  const r = R.rules.must(id)
  return r.discovery === 'explore' && (r.tier ?? 1) <= g.state.ward
    && (hintTools[id] ?? []).every(prim => g.isUnlocked('prim', prim))
    && (r.phase !== 'inscription' || g.hasResearch('r.ins'))
}

/** Available upgrades keep benefit previews; native drawing instructions wait for the tool. */
export function researchExplanationAvailable(g: Game, id: string): boolean {
  return g.hasResearch(id) || g.researchDiscovered(id)
    || (g.researchReady(id) && !(R.research.must(id).unlocks.prims?.length))
}

/** Share one policy between tooltip definitions, WIKI rendering and search indexing. */
export function glossaryAvailable(g: Game, entry: { nameKey: string }): boolean {
  if (entry.nameKey === 'node.splitter' || entry.nameKey === 'node.merger') return g.isUnlocked('node', entry.nameKey.slice(5))
  const named = R.named.all().find(n => n.nameKey === entry.nameKey)
  if (named) return !named.hidden || g.namedDiscovered(named.id)
  const rule = R.rules.all().find(r => r.nameKey === entry.nameKey)
  if (rule) return ruleRevealed(g, rule.id)
  const primitive = R.primitives.all().find(p => p.nameKey === entry.nameKey)
  return !primitive || g.isUnlocked('prim', primitive.id)
    || (!!primitive.unlock && g.researchDiscovered(primitive.unlock))
}

export function commandAvailable(g: Game, id: string): boolean {
  if (id === 'cmd.outline') return g.consoleUnlocked('prim', 'segment')
  if(id==='cmd.paint'||id==='cmd.fill')return canPaintTool(g.ctx().paint,id==='cmd.fill'?'fill':'stroke')
  if(id==='cmd.ins')return g.hasResearch('r.ins')
  const tool = id.replace(/^cmd\./, '')
  if (R.primitives.has(tool)) return g.consoleUnlocked('prim', tool)
  if (R.constructs.has(tool)) return g.consoleUnlocked('construct', tool)
  return true
}
