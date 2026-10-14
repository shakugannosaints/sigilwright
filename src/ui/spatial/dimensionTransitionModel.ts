import type { Game } from '../../core/economy/game'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'

export const DIMENSION_TRANSITION_SECONDS = 6
export const DIMENSION_CROSSING_SECONDS = 2.4
export const DIMENSION_REDUCED_SECONDS = 1.1
export const ease = (from:number,to:number,t:number) => {
  const x=Math.max(0,Math.min(1,(t-from)/(to-from)))
  return x*x*(3-2*x)
}
export const transitionPhase = (t:number) => t<1.2?'charge':t<2.8?'cross':t<5?'reveal':'land'
export function transitionFrame(t:number,reduced=false) {
  const end=reduced?DIMENSION_REDUCED_SECONDS:DIMENSION_TRANSITION_SECONDS
  return {phase:reduced?'reduced':transitionPhase(t),done:t>=end,
    crossed:t>=(reduced?.45:DIMENSION_CROSSING_SECONDS),
    opacity:reduced?ease(0,.3,t)*(1-ease(.65,end,t)):ease(0,.35,t)*(1-ease(5.15,end,t)),
    veil:reduced?0:ease(1.85,2.35,t)*(1-ease(2.55,3.1,t))}
}

/** Freeze only presentation data. This path neither solves nor awards discoveries. */
export function arrivalDrawing(g:Game,current?:SigilDoc) {
  const valid=(doc:SigilDoc|undefined):doc is SigilDoc => !!doc&&doc.dimension!==3&&doc.shapes.length>0
  const draft=g.state.studioDrafts?.['2']?.doc
  let doc=valid(current)?current:valid(draft)?draft:undefined
  if(!doc) {
    const latest=g.state.designOrder.map(id=>g.state.designs[id]).filter(d=>valid(d?.doc))
      .sort((a,b)=>b.updated-a.updated)[0]
    doc=latest?.doc??emptyDoc()
  }
  const refs:Record<string,SigilDoc>={}
  for(const key of g.referencedDesignKey(doc).split(',').filter(Boolean)) {
    const id=key.split(':')[0],d=g.state.designs[id]
    if(d)refs[id]=structuredClone(d.doc)
  }
  return {doc:structuredClone(doc),refs}
}
export const arrivalPending = (g:Game,trial?:string) =>
  g.hasResearch('r.dimension.entry')&&!g.state.dimensionProgress.studioArrivalSeen&&!trial
