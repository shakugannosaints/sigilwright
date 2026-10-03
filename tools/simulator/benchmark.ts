import { Game } from '../../src/core/economy/game'
import type { GameState } from '../../src/core/economy/types'

export type ProductionConfiguration = Pick<GameState, 'designs' | 'designOrder' | 'blueprint' | 'ley'>

/** Drawing documents are immutable between saveDesign calls; hold their current revisions. */
export function productionConfiguration(g: Game): ProductionConfiguration {
  return {
    designs: Object.fromEntries(Object.entries(g.state.designs).map(([id, d]) => [id, { ...d }])),
    designOrder: [...g.state.designOrder], blueprint: structuredClone(g.state.blueprint), ley: structuredClone(g.state.ley),
  }
}

/** Freeze both paid investment and geometric evaluation before a destructive reset. */
export function productionBenchmark(g: Game, configuration?: ProductionConfiguration): Game {
  const reference = new Game({ ...g.economicSnapshot(), ...(configuration ?? {}) })
  const ids = [...new Set(reference.state.blueprint.nodes.map(n => n.design).filter(Boolean))] as string[]
  const analyses = new Map(ids.map(id => [id, configuration ? reference.analysisFor(id) : g.analysisFor(id)]))
  reference.analysisFor = id => analyses.get(id) ?? undefined
  const quality = g.bestCurveP()
  reference.bestCurveP = () => quality
  return reference
}
