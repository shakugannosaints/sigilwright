import { measureMainThread } from '../../core/performance'
import type { Game } from '../../core/economy/game'
import type { GameState } from '../../core/economy/types'
import { serialize } from '../../core/save/save'

interface Fragment { fields: unknown[]; json: string }
interface Capture { owner: GameState; fragments: WeakMap<object, Fragment> }
const captures = new WeakMap<Game, Capture>()
/** Saved documents are immutable between revisions, as in SavePartsBuilder.
 * Scalar metadata and small mutable arrays are compared by current value. */
function signature(value: object, excluded?: string): unknown[] {
  return Object.entries(value).filter(([key]) => key !== excluded).flatMap(([key, entry]) =>
    Array.isArray(entry) ? [key, entry, entry.length, ...entry] : [key, entry])
}
function fragment(capture: Capture, value: object, fields: unknown[], build: () => object): string {
  const old = capture.fragments.get(value)
  if (old && old.fields.length === fields.length && fields.every((v,i) => v === old.fields[i])) return old.json
  const json = JSON.stringify(build())
  capture.fragments.set(value, { fields, json }); return json
}
/** Geometry and forecasts read saved drawings, never editor undo or run recordings. */
export function analysisSnapshot(g: Game): string {
  return measureMainThread('snapshot', () => {
    let capture = captures.get(g)
    if (!capture || capture.owner !== g.state) {
      capture = { owner: g.state, fragments: new WeakMap() }; captures.set(g, capture)
    }
    const designs = g.state.designOrder.filter(id => g.state.designs[id]).map(id => {
      const d = g.state.designs[id]
      const json = fragment(capture, d, signature(d, 'history'), () => ({ ...d, history: [] }))
      return `${JSON.stringify(id)}:${json}`
    }).join(',')
    const album = g.state.album.map(entry => fragment(capture, entry, signature(entry), () => entry)).join(',')
    // Only the small root is walked each time. Concatenate actual JSON records,
    // not regex replacements that could collide with names or nested fields.
    const root = serialize({ ...g.state, spatialWorld:{...g.state.spatialWorld,run:{key:'',seconds:0}}, designs: undefined, album: undefined, speedrun: undefined, worldEnding: undefined, worldPlans: undefined, studioDraft: undefined, studioDrafts: undefined } as unknown as GameState)
    return `${root.slice(0,-1)},"designs":{${designs}},"album":[${album}]}`
  })
}
