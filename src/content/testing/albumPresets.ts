import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { albumCheck, endingReached, enshrine } from '../economy/chapter6'
import presets from './albumPresets.json'

/** Real geometry snapshots; scores and signatures are always evaluated by the live rules. */
export function fillTestAlbum(g: Game): void {
  const copy = (doc: unknown): SigilDoc => JSON.parse(JSON.stringify(doc)) as SigilDoc
  const design = (key: string, name: string, doc: SigilDoc): string => {
    const flag = 'testing.album.' + key
    const previous = 'd' + g.state.flags[flag]
    if (g.state.designs[previous]) {
      g.state.designs[previous].doc = doc
      g.state.designs[previous].rev++
      g.state.designs[previous].updated = Date.now()
      g.invalidate()
      return previous
    }
    const id = g.createDesign(name, doc)
    g.state.flags[flag] = Number(id.slice(1))
    return id
  }
  const children = {
    helper: design('helper', '十二重基础子阵', copy(presets.helper)),
    strong: design('strong', '六芒基础子阵', copy(presets.strong)),
  }
  g.state.album = []
  g.invalidate()
  const ids = presets.works.map((work, index) => {
    const doc = copy(work.doc)
    const child = 'child' in work ? children[work.child as keyof typeof children] : undefined
    if (child) for (const shape of doc.shapes) {
      if (shape.prim === 'sub') shape.p.did = Number(child.slice(1))
    }
    return design(String(index), work.name, doc)
  })
  // Put the weakest work into the lowest threshold slot. Existing player designs and blueprint
  // are untouched; all album entries go through the same checks as player submissions.
  ids.sort((a, b) => albumCheck(g, a)!.P - albumCheck(g, b)!.P)
  for (const id of ids) {
    if (!enshrine(g, id)) throw new Error(`Invalid test album preset: ${g.state.designs[id].name}`)
  }
  if (!endingReached(g.state.album)) throw new Error('Test album did not reach the ending')
}
