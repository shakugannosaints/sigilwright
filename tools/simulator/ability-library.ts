import type { Game } from '../../src/core/economy/game'
import type { SigilDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'

const ability = (name: string) => /^audit (nesting|curve) ability /.test(name)
const geometry = (doc: SigilDoc) => JSON.stringify({ ...doc, ins: undefined })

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
    if (!d || !ability(d.name)) continue
    const key = geometry(d.doc), previous = library.get(key)
    if (!previous) library.set(key, id)
    else if (!held.has(id)) g.deleteDesign(id)
    else if (!held.has(previous)) { g.deleteDesign(previous); library.set(key, id) }
  }
  return library
}

export function keepAbilityDesign(g: Game, library: Map<string, string>, name: string, doc: SigilDoc): string {
  const key = geometry(doc), previous = library.get(key)
  if (previous && g.state.designs[previous]) return previous
  const id = g.createDesign(name, doc)
  library.set(key, id)
  return id
}
