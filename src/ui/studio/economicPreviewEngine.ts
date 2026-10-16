import { Game } from '../../core/economy/game'
import { deserialize, serialize } from '../../core/save/save'
import { applyPaintStar, paintStar } from '../../core/paint/stars'
import type { SigilDoc } from '../../core/sigil/types'
import { economicDetail, economicPreview, type EconomicDetail, type EconomicPreview } from '../sigil/economicPreview'
import type { SubInspection } from '../../core/sigil/sub-inspection'
import {designRate} from './metrics'
import { amplifierCapacity } from '../../content/economy/nodes'

export interface EconomicPreviewRequest { seq: number; snapshot?: string; doc: SigilDoc; id?: string; inspect?: boolean; compare?: boolean; refine?: string }
export interface EconomicPreviewReply { seq: number; economy?: EconomicPreview; inspection?: SubInspection; baseline?: EconomicDetail; error?: boolean; performanceMs?: number; marginal?: { before: string; after: string; kind?: 'ampCapacity' | 'ampFollow' } }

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
    if(request.refine){
      const g=this.game,id=request.refine,level=g.researchLevel(id),star=paintStar(id)
      if(star ? !id.includes('.refine')||!g.starReady(id) : !id.startsWith('r.coating.refine.')||!g.researchReady(id)||level>=g.researchLimit(id))throw new Error('paint.invalid')
      const snapshot=star?serialize(g.state):undefined
      const before=economicPreview(g,request.doc,request.id)
      const geometry=g.analyzeDoc(request.doc,request.id)
      const follows = id.endsWith('.ampFollow') || !!star && g.researchLevel('r.coating.refine.ampFollow') < (star.receipts['r.coating.refine.ampFollow'] ?? 0)
      const kind = geometry.kind === 'amplifier' ? follows ? 'ampFollow' : 'ampCapacity' : undefined
      const rate=(economy:NonNullable<typeof before>)=> kind === 'ampFollow' ? String(100 * (economy.paint?.amplifier?.follow ?? 0))
        : kind === 'ampCapacity' ? amplifierCapacity({ stats:g.stats,analysis:{...geometry,economy} }).toString()
        : designRate({...geometry,economy},g).toString()
      try{
        if(star){g.state.stars.push(id);applyPaintStar(g.state,id);g.invalidate()}
        else {g.state.researchLv[id]=level+1;if(!g.state.research.includes(id))g.state.research.push(id);g.invalidate()}
        const after=economicPreview(g,request.doc,request.id)
        if(!before||!after||before.paint?.complete===false||after.paint?.complete===false)throw new Error('coating.unfinished')
        return {seq:request.seq,marginal:{before:rate(before),after:rate(after),kind}}
      }finally{if(snapshot)g.state=deserialize(snapshot);else{g.state.researchLv[id]=level;if(level===0)g.state.research=g.state.research.filter(r=>r!==id)}g.invalidate()}
    }
    return request.inspect ? { seq: request.seq, ...economicDetail(this.game, request.doc, request.id, request.compare) }
      : { seq: request.seq, economy: economicPreview(this.game, request.doc, request.id) }
  }
}
