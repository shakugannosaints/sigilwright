import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { albumCheck, albumCommission, endingReached, enshrine } from '../economy/chapter6'
import { graduationHex, graduationSamples } from './graduationPresets'

/** Real geometry snapshots; scores and signatures are always evaluated by the live rules. */
export function fillTestAlbum(g: Game): void {
  const copy = (doc: unknown): SigilDoc => JSON.parse(JSON.stringify(doc)) as SigilDoc
  const design = (key: string, name: string, doc: SigilDoc): string => {
    const flag = 'testing.album.' + key
    const previous = 'd' + g.state.flags[flag]
    if (g.state.designs[previous]) {
      g.state.designs[previous].doc = doc
      g.state.designs[previous].name = name
      g.state.designs[previous].rev++
      g.state.designs[previous].updated = Date.now()
      delete g.state.designs[previous].unresolved
      g.invalidate()
      return previous
    }
    const id = g.createDesign(name, doc)
    g.state.flags[flag] = Number(id.slice(1))
    return id
  }
  const child = design('graduation-base', '四层六芒基础子阵', graduationHex())
  g.state.album = []
  g.invalidate()
  for (const work of graduationSamples(Number(child.slice(1)))) {
    const id = design(String(work.slot), work.name, copy(work.doc))
    // This explicit developer cheat supplies the one-time graduation materials.
    for (const [currency, amount] of Object.entries(albumCommission(g, work.slot)))
      g.state.res[currency] = g.state.res[currency].max(amount)
    for (let stage = 1; stage <= 3; stage++) {
      if (!enshrine(g, id, work.slot)) throw new Error(`Invalid test album preset: ${work.name}: ${albumCheck(g, id, work.slot)?.reqs.filter(r => !r.ok).map(r => r.key).join(', ')}`)
      if (g.state.album.find(e => e.slot === work.slot)?.stage === 3) break
    }
  }
  if (!endingReached(g.state.album)) throw new Error('Test album did not reach the ending')
}
