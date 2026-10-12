import '../../src/content'
import { createRoot } from 'react-dom/client'
import { ReactFlow, ReactFlowProvider } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Game } from '../../src/core/economy/game'
import { importSave, serialize, deserialize } from '../../src/core/save/save'
import { game, replaceGame } from '../../src/ui/runtime'
import { useGameChange, useUI } from '../../src/ui/store'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { BlueprintDisplayProvider } from '../../src/ui/blueprint/BlueprintDisplay'
import { blueprintPreviewsFor } from '../../src/ui/blueprint/blueprintPreviewClient'
import { blueprintPreviewKey } from '../../src/ui/blueprint/blueprintPreview'
import { nodeTypes, edgeTypes } from '../../src/ui/blueprint/nodes'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/blueprint.css'

const g = new Game()
const drawing = (r: number) => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: r, rot: 0 }).doc
const did = g.createDesign('前台只读阵图', drawing(.6))
g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: did, x: 0, y: 0 })
g.state.blueprint.nodes[0].x = 300
g.state.blueprint.links.push({ id: 'wire', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
g.invalidate()
replaceGame(g)
useUI.setState(s => ({ view: 'blueprint', settings: { ...s.settings, guide: false, reduceMotion: true } }))
let graphReads = 0, analysisReads = 0, productionReads = 0, currentDesign = did
const flowGetter = Object.getOwnPropertyDescriptor(Game.prototype, 'flow')!.get!
function trace() {
  const owner = game
  Object.defineProperty(owner, 'flow', { get() { graphReads++; return flowGetter.call(owner) } })
  const analysis = owner.analysisFor.bind(owner), production = owner.productionShape.bind(owner)
  owner.analysisFor = id => { analysisReads++; return analysis(id) }
  owner.productionShape = id => { productionReads++; return production(id) }
}
trace()
Object.assign(window, { blueprintDisplayHarness: {
  replaceOwner() { game.state = deserialize(serialize(game.state)); game.invalidate(); game.bus.emit('change', undefined) },
  edit(radius: number) { const d = game.state.designs[currentDesign]; d.doc = addShape(drawing(radius), 'tri', { cx: .3, cy: .1, R: .2, rot: radius }).doc; d.rev++; game.invalidate(); game.bus.emit('change', undefined) },
  load(code: string) { replaceGame(new Game(importSave(code))); currentDesign = game.state.designOrder[0]; graphReads = analysisReads = productionReads = 0; trace(); useUI.setState({ view: 'blueprint' }); game.bus.emit('change', undefined) },
  report() { const current = blueprintPreviewsFor(game).current(blueprintPreviewKey(game)); return {
    graphReads, analysisReads, productionReads, cachedGraph: !!game.peekFlow(), ready: !!current?.display, error: !!current?.error,
    output: current?.display?.nodes.get('source')?.out.fire.fire?.toString(), shapes: game.state.designs[currentDesign].doc.shapes.length,
    previewShapes: current?.display?.designs[currentDesign]?.features.shapes.length, nodeCount: current?.display?.nodes.size,
  } },
} })
function Fixture() {
  useGameChange(true)
  const nonce = useUI(s => s.gameNonce)
  return <main style={{ height: '100vh', position: 'relative' }}><ReactFlowProvider key={nonce}><BlueprintDisplayProvider g={game}>
    <ReactFlow nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={.02} fitView nodes={game.state.blueprint.nodes.map(n => ({ id: n.id, type: n.type, position: { x: n.x, y: n.y }, data: { nodeId: n.id } }))}
      edges={game.state.blueprint.links.map(l => ({ id: l.id, source: l.from, target: l.to, sourceHandle: l.fromPort, targetHandle: l.toPort, type: 'flow' }))} />
  </BlueprintDisplayProvider></ReactFlowProvider></main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
