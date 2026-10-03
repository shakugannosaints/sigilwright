import type { Game } from '../../src/core/economy/game'
import type { SigilDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'

const ability = (name: string) => /^audit (nesting|curve) ability /.test(name)
const geometry = (doc: SigilDoc) => JSON.stringify({ ...doc, ins: undefined })
const candidate = (doc: SigilDoc) => `production:${JSON.stringify(doc)}`

/** These are the simulator's benchmark gallery, never a player's drawings.
 * Inscription variants are still evaluated for production; their fixed geometric
 * score and imported child geometry need only one identical saved document. */
export function compactAbilityLibrary(g: Game): Map<string, string> {
  const held = new Set<string>([
    ...g.state.blueprint.nodes.map(n => n.design).filter((id): id is string => !!id),
    ...Object.values(g.state.supplyPlans).flatMap(p => p.blueprint.nodes.map(n => n.design).filter((id): id is string => !!id)),
    ...g.state.album.map(a => a.did),
  ])
  for (const d of Object.values(g.state.designs)) for (const shape of d.doc.shapes) {
    const child = R.primitives.get(shape.prim)?.nested?.(shape.p)
    if (child) held.add(`d${child.did}`)
  }
  const library = new Map<string, string>()
  for (const id of [...g.state.designOrder]) {
    const d = g.state.designs[id]
    if (!d || !ability(d.name) && d.name !== 'audit candidate') continue
    const key = ability(d.name) ? geometry(d.doc) : candidate(d.doc), previous = library.get(key)
    if (!previous) library.set(key, id)
    else if (!held.has(id)) g.deleteDesign(id)
    else if (!held.has(previous)) { g.deleteDesign(previous); library.set(key, id) }
  }
  return library
}

export function keepAbilityDesign(g: Game, library: Map<string, string>, name: string, doc: SigilDoc): string {
  return keepDesign(g,library,name,doc,geometry(doc))
}

/** Production includes the complete inscription; only byte-equivalent candidate documents share an ID. */
export function keepProductionDesign(g: Game, library: Map<string, string>, doc: SigilDoc): string {
  return keepDesign(g,library,'audit candidate',doc,candidate(doc))
}

function keepDesign(g: Game,library:Map<string,string>,name:string,doc:SigilDoc,key:string):string {
  const previous = library.get(key)
  if (previous && g.state.designs[previous]) return previous
  const id = g.createDesign(name, doc)
  library.set(key, id)
  return id
}
