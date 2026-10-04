import type { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'

/** Ordinary core detection precedes capacity settlement and inscriptions.
 * Nested documents remain on the full evaluator; their child budget is semantic.
 * This only reuses a known amplifier's zero generator-quality, never estimates
 * a generator's score or omits a production candidate. */
export function plainGeneratorQuality() {
  let owner: Game | undefined
  const kinds=new Map<string,{key:string;amplifier:boolean}>()
  return (g:Game,id:string)=>{
    if(owner!==g){owner=g;kinds.clear()}
    const d=g.state.designs[id]
    if(!d || d.doc.shapes.some(s=>{const p=R.primitives.get(s.prim);return p?.nested || p?.loadIn}))return g.designQuality(id)
    const [, , ...geometry]=JSON.parse(g.geometryContextKey())
    const key=JSON.stringify([d.rev,geometry]),cached=kinds.get(id)
    if(cached?.key===key && cached.amplifier)return 0
    const semantic = g.savedAnalysisKey(id)!, shape = g.productionShape(id)!
    // Quality is settled before named recognition; retaining this exact score
    // avoids a full-library pattern scan without changing discovery checks.
    g.rememberDesignQuality(id, semantic, shape.kind, shape.quality)
    if(cached?.key!==key)kinds.set(id,{key,amplifier:shape.kind==='amplifier'})
    return shape.kind === 'generator' ? shape.quality : 0
  }
}
