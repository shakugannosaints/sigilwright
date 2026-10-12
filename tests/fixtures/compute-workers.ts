import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { serialize, deserialize } from '../../src/core/save/save'
import { PreviewEngine } from '../../src/ui/studio/preview'
import { summariesFor } from '../../src/ui/blueprint/librarySummaries'
import { blueprintPreviewKey } from '../../src/ui/blueprint/blueprintPreview'
import { shellPreviewKey } from '../../src/ui/shell/shellPreview'

// Native Worker verification uses the same inputs against the old entrypoints
// and the shared production asset. No runtime, storage or background game loop.
export function computeWorkerCases() {
  const g = new Game()
  g.state.ward = 6
  g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.invalidate()
  const triangle = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
  const leaf = g.createDesign('leaf', triangle)
  const circle = g.createDesign('circle', addShape(triangle, 'circle', { cx: 0, cy: 0, r: .7 }).doc)
  const parent = g.createDesign('parent', addShape(emptyDoc(), 'sub', { did: Number(leaf.slice(1)), cx: 0, cy: 0, r: .8, rot: 0 }).doc)
  const doc = g.state.designs[parent].doc, snapshot = serialize(g.state)
  const geometry = { id: 1, snapshot, doc, selfId: parent, namedFound: [] }
  const base = new PreviewEngine().compute(geometry)
  const shellGame=new Game(deserialize(snapshot))
  shellGame.state.blueprint.nodes.push({id:"shell-source",type:"sigil",design:parent,x:0,y:0})
  shellGame.invalidate()
  const now = g.state.lastSeen
  const requests = g.state.designOrder.map(id => ({ id, key: summariesFor(g).key(g, id) }))
  return [
    { role: 'analysis', requests: [geometry, { id: 2, doc: triangle, namedFound: [] }], terminal: { type: 'hints' } },
    { role: 'economy', requests: [{ seq: 1, snapshot, doc, id: parent, inspect: true, compare: true },
      { seq: 2, doc: triangle }], terminal: { seq: true } },
    { role: 'hints', requests: [{ ...geometry, base }], terminal: { type: 'hints' } },
    { role: 'import', requests: [{ snapshot, bundle: { legacy: { name: 'imported', doc: triangle } }, curves: [] }], terminal: { type: 'done' } },
    { role: 'curve', requests: [{ snapshot, requests: [leaf, circle, parent].map(id => ({ id, key: g.curveScoreKey(id) })) }], terminal: { done: true } },
    { role: 'recovery', requests: [{ id: 1, snapshot, layer: 'reforge', scores: [] }], terminal: { id: true } },
    { role: 'saveLoad', requests: [{ id: 1, raw: snapshot }, { id: 2, kind: 'prepare', raw: snapshot, now },
      { id: 3, kind: 'tick', dt: .1, now: now + 100 }, { id: 4, kind: 'handoff', now: now + 100 }], terminal: { id: true } },
    { role: 'library', requests: [{ seq: 1, snapshot, requests }, { seq: 2, requests:requests.slice(0,1) }, { seq: 3, snapshot, requests: [] }], terminal: { done: true } },
    { role: 'blueprint', requests: [{ seq: 1, key: blueprintPreviewKey(g), snapshot }], terminal: { seq: true } },
    { role: 'shell', requests: [{ seq: 1, key: shellPreviewKey(shellGame), snapshot:serialize(shellGame.state) }], terminal: { seq: true, partial: false } },
  ]
}
