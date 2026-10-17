import { createHash } from 'node:crypto'
import type { Game } from '../../src/core/economy/game'
import type { SigilDoc } from '../../src/core/sigil/types'

/** Counterpart documents retain every shape, reference and inscription. */
export function clearPhysicalColor(doc:SigilDoc):SigilDoc {
  const {paint:_paint,areaPaint:_areas,...body}=doc
  return {...body,shapes:doc.shapes.map(s=>{const {paint:_paint,ink:_ink,...shape}=s;return shape})}
}
const stable=(value:unknown):string=>JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)
const digest=(value:unknown)=>createHash('sha256').update(stable(value)).digest('hex')

/** Resolve reference identity by content, so extra colored copies cannot make
 * two otherwise identical drawings appear different just because IDs differ. */
export function pairedBlueprintProof(g:Game) {
  const memo=new Map<string,string>(),allIds=new Set<string>()
  const design=(id:string):string=>{
    if(memo.has(id))return memo.get(id)!
    // A canonical connected reference program handles finite cyclic diagrams
    // without unfolding their logical instances or depending on saved IDs.
    const indices=new Map<string,number>(),definitions:unknown[]=[]
    const visit=(key:string):number=>{
      if(indices.has(key))return indices.get(key)!
      const source=g.state.designs[key];if(!source)throw Error('Missing paired source '+key)
      allIds.add(key)
      const index=definitions.length;indices.set(key,index);definitions.push(null)
      const doc=clearPhysicalColor(source.doc)
      definitions[index]={purpose:doc.purpose,ins:doc.ins,shapes:doc.shapes.map(s=>({
        id:s.id,seq:s.seq,prim:s.prim,guide:!!s.guide,bind:s.bind,
        p:s.prim==='sub'?{...s.p,did:visit('d'+s.p.did)}:s.p,
      }))}
      return index
    }
    visit(id);const value=digest(definitions)
    memo.set(id,value);return value
  }
  const nodes=g.state.blueprint.nodes.map(n=>({...n,design:n.design?design(n.design):undefined}))
  const blueprint={nodes,links:g.state.blueprint.links,ley:g.state.ley}
  return {hash:digest(blueprint),blueprint,documents:allIds.size}
}
