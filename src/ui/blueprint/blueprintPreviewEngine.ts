import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import Decimal from 'break_eternity.js'
import { blueprintPreviewKey, computeBlueprintPreview, type BlueprintPreview } from './blueprintPreview'

export interface BlueprintInventory { resources: Record<string, string>; queued: Record<string, number> }
export interface BlueprintPreviewRequest { seq: number; key: string; snapshot?: string; inventory?: BlueprintInventory }
export interface BlueprintPreviewReply { seq: number; key: string; preview?: BlueprintPreview; error?: string; performanceMs?: number }
export class BlueprintPreviewEngine {
  private game?: Game
  evaluate(request: BlueprintPreviewRequest): BlueprintPreviewReply {
    const next = request.snapshot !== undefined ? new Game(deserialize(request.snapshot)) : this.game
    if (!next) throw new Error('Blueprint preview requires an initial snapshot')
    if (request.inventory) {
      next.state.res = Object.fromEntries(Object.entries(request.inventory.resources).map(([id, n]) => [id, new Decimal(n)]))
      for (const n of next.state.blueprint.nodes) if (Object.hasOwn(request.inventory.queued, n.id))
        n.cfg = { ...n.cfg, queued: request.inventory.queued[n.id] }
      next.invalidate('flow')
    }
    if (blueprintPreviewKey(next) !== request.key) throw new Error('Blueprint snapshot context mismatch')
    if (this.game && next !== this.game) next.reuseAnalysisCaches(this.game)
    this.game = next
    return { seq: request.seq, key: request.key, preview: computeBlueprintPreview(next) }
  }
}
