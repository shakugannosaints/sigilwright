import type { GameState } from '../economy/types'
import type { SigilDoc } from '../sigil/types'

export const isRetiredInfinityResearch = (id: string): boolean => id.startsWith('r.infinity.') || id.startsWith('r.ink.') || id.startsWith('r.boundary.')

/** Read withdrawn container IDs as ordinary finite references, never as new tools. */
export function finitePrimitive(id: string): string {
  return id === 'sequence' || id === 'limit' ? 'sub' : id
}

/** Freeze saved continuation geometry and keep the referenced drawing in place. */
export function retireInfinityDoc(doc: SigilDoc | undefined): boolean {
  if (!Array.isArray(doc?.shapes)) return false
  let changed = false
  if(doc.purpose==='processing'){delete doc.purpose;changed=true}
  for (const shape of doc.shapes) {
    if (!shape?.p || typeof shape.p !== 'object') continue
    if (finitePrimitive(shape.prim) !== shape.prim) {
      shape.prim = 'sub'
      for (const key of ['seed', 'anchor', 'all']) delete shape.p[key]
      changed = true
    }
    if (shape.bind?.construct === 'advance') { delete shape.bind; changed = true }
    for (const key of ['inputCenter', 'inputRadius', 'familyOutput']) if (key in shape.p) {
      delete shape.p[key]; changed = true
    }
  }
  return changed
}

/** Only experimental state is retired; wallets, layouts and native tool receipts survive. */
export function retireInfinityState(state: GameState): void {
  delete (state as unknown as Record<string, unknown>).infinity
  for (const key of Object.keys(state.flags ?? {})) if (key.startsWith('infinity.') ||
    ['tool.prim.sequence', 'tool.prim.limit', 'tool.construct.advance', 'tool.family.solutions', 'tool.tool.family.solutions'].includes(key))
    delete state.flags[key]
  const oldResearch = state.research ?? []
  state.researchHistory=(state.researchHistory??[]).filter(id=>!isRetiredInfinityResearch(id))
  state.research = oldResearch.filter(id => !isRetiredInfinityResearch(id))
  for (const key of Object.keys(state.researchLv ?? {})) if (isRetiredInfinityResearch(key)) delete state.researchLv[key]
  for (const key of Object.keys(state.rules ?? {})) if (key === 'core.family' || key === 'st.response' || key.startsWith('st.family.')) delete state.rules[key]
  for (const design of Object.values(state.designs ?? {})) {
    if (retireInfinityDoc(design.doc)) design.rev = (Number.isFinite(design.rev) ? design.rev : 0) + 1
    for (const revision of design.history ?? []) retireInfinityDoc(revision.doc)
  }
  for (const entry of state.album ?? []) retireInfinityDoc(entry.doc)
  retireInfinityDoc(state.studioDraft?.doc)
}
