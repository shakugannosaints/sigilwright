import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import type { SigilDoc } from '../../core/sigil/types'
import { economicDetail, economicPreview, type EconomicDetail, type EconomicPreview } from '../sigil/economicPreview'
import type { SubInspection } from '../../core/sigil/sub-inspection'

export interface EconomicPreviewRequest { seq: number; snapshot?: string; doc: SigilDoc; id?: string; inspect?: boolean; compare?: boolean }
export interface EconomicPreviewReply { seq: number; economy?: EconomicPreview; inspection?: SubInspection; baseline?: EconomicDetail; error?: boolean; performanceMs?: number }

/** The client sends another snapshot only when economic semantics or saved designs change. */
export class EconomicPreviewEngine {
  private game?: Game
  evaluate(request: EconomicPreviewRequest): EconomicPreviewReply {
    if (request.snapshot !== undefined) {
      const next = new Game(deserialize(request.snapshot))
      if (this.game) next.reuseAnalysisCaches(this.game)
      this.game = next
    }
    if (!this.game) throw new Error('Economic preview requires an initial snapshot')
    return request.inspect ? { seq: request.seq, ...economicDetail(this.game, request.doc, request.id, request.compare) }
      : { seq: request.seq, economy: economicPreview(this.game, request.doc, request.id) }
  }
}
