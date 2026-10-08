import { R } from '../registry'
import type { GameState } from './types'
import type { SigilDoc } from '../sigil/types'
import { newState } from './state'

/** Economic restart keeps discoveries, drawings and learned native drafting permissions. */
export function infinityRestart(old: GameState, tools: string[]): GameState {
  const fresh = newState()
  fresh.created = old.created; fresh.lastSeen = old.lastSeen
  fresh.life.playTime = old.life.playTime; fresh.life.shapesPlaced = old.life.shapesPlaced; fresh.life.designsSaved = old.life.designsSaved
  fresh.designs = old.designs; fresh.designOrder = old.designOrder; fresh.designFolders = old.designFolders; fresh.nextId = old.nextId
  fresh.named = old.named; fresh.techniques = old.techniques; fresh.trials = old.trials; fresh.album = old.album; fresh.leyPresets = old.leyPresets
  fresh.researchHistory = old.researchHistory; fresh.guide = old.guide; fresh.seen = old.seen
  fresh.speedrun = old.speedrun
  for (const rule of R.rules.all()) if (rule.discovery === 'explore') fresh.rules[rule.id] = old.rules[rule.id] ?? 'unknown'
  for (const [key, value] of Object.entries(old.flags)) if (key.startsWith('ley.') || key.startsWith('trial.') || key.startsWith('tool.')) fresh.flags[key] = value
  for (const tool of tools) fresh.flags[`tool.${tool}`] = 1
  fresh.flags.ending = 1; fresh.flags['infinity.rank'] = 1
  fresh.research = ['r.infinity.input']; fresh.researchHistory = [...new Set([...fresh.researchHistory, ...fresh.research])]
  fresh.rules['core.family'] = 'mastered'; fresh.rules['st.response'] = 'mastered'
  return fresh
}

export const infinityTemplate = (): SigilDoc => ({ nextSeq: 4, shapes: [
  { id: 's1', seq: 1, prim: 'circle', p: { cx: -.15, cy: 0, r: .18, inputCenter: 1, inputRadius: 1 } },
  { id: 's2', seq: 2, prim: 'tri', p: { cx: -.15, cy: 0, R: .18, rot: Math.PI / 2 }, bind: { construct: 'inscribe', source: 's1', args: { n: 3, rot: Math.PI / 2 } } },
  { id: 's3', seq: 3, prim: 'tri', p: { cx: .55, cy: 0, R: .1, rot: Math.PI / 2 } },
] })
export const infinityContainer = (did: number): SigilDoc => ({ nextSeq: 4, shapes: [
  { id: 's1', seq: 1, prim: 'circle', guide: true, p: { cx: -.15, cy: 0, r: .15 } },
  { id: 's2', seq: 2, prim: 'circle', guide: true, p: { cx: .10, cy: 0, r: .35 } },
  { id: 's3', seq: 3, prim: 'sequence', p: { cx: 0, cy: 0, r: .85, rot: 0, did, seed: 1, anchor: 2, all: 0 } },
] })
