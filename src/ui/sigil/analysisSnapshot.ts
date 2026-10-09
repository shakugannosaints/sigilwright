import { measureMainThread } from '../../core/performance'
import type { Game } from '../../core/economy/game'
import { serialize } from '../../core/save/save'

/** Geometry and forecasts read saved drawings, never editor undo or run recordings. */
export function analysisSnapshot(g: Game): string {
  return measureMainThread('snapshot', () => {
    const designs = Object.fromEntries(g.state.designOrder.filter(id => g.state.designs[id]).map(id => [id, { ...g.state.designs[id], history: [] }]))
    return serialize({ ...g.state, designs, speedrun: undefined, studioDraft: undefined })
  })
}
