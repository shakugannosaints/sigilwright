import { createRoot } from 'react-dom/client'
import { ReactFlowProvider } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { game, saveNow, replaceGame } from '../../src/ui/runtime'
import { Game } from '../../src/core/economy/game'
import { deserialize } from '../../src/core/save/save'
import { Studio } from '../../src/ui/studio/Studio'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useGameChange, useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { SigilNode } from '../../src/ui/blueprint/nodes'
import { BlueprintDisplayProvider } from '../../src/ui/blueprint/BlueprintDisplay'
import { saveCurrent } from '../../src/ui/studio/Studio'
import type { SigilDoc } from '../../src/core/sigil/types'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const stored = localStorage.getItem('sigilwright.save.v1')
if (stored) replaceGame(new Game(deserialize(stored)))
useUI.setState(s => ({ view: 'studio', settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useStudio.getState().load(undefined, { resume: true })
useUI.getState().resumeStudio()
installDeviceWatch()
const counters = { geometry: 0, curve: 0, discoveries: 0 }
const analyze = game.analyzeDoc.bind(game), curve = game.curveQuality.bind(game), notice = game.notice.bind(game)
game.analyzeDoc = (doc, id) => { if (doc.shapes.length) counters.geometry++; return analyze(doc, id) }
game.curveQuality = doc => { if (doc.shapes.length) counters.curve++; return curve(doc) }
game.notice = a => { if (a.shapesTotal) counters.discoveries++; return notice(a) }
const draw = (count = 100) => {
  const doc: SigilDoc = { nextSeq: count + 1, shapes: Array.from({ length: count }, (_, i) => ({
    id: `s${i + 1}`, seq: i + 1, prim: 'tri', p: { cx: (i % 10 - 4.5) * .13, cy: (Math.floor(i / 10) - 4.5) * .13, R: .035, rot: 0 },
  })) }
  useStudio.getState().commit(doc)
}
const drawNested = () => {
  game.state.ward = 3
  game.state.research = [...new Set([...game.state.research, 'r.sub'])]
  game.invalidate()
  const child = game.createDesign('child', { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .6, rot: 0 } }] })
  draw()
  const doc = useStudio.getState().doc
  useStudio.getState().commit({ nextSeq: 102, shapes: [...doc.shapes, { id: 's101', seq: 101, prim: 'sub', p: { cx: 0, cy: 0, r: .5, did: Number(child.slice(1)), rot: 0 } }] })
}
const report = () => {
  const st = useStudio.getState(), id = st.designId
  return { ...counters, enabled: st.solveEnabled, ready: st.solveReady, id, shapes: st.doc.shapes.length,
    unresolved: id ? !!game.state.designs[id]?.unresolved : undefined,
    slots: game.slotsUsed(), nodes: game.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => ({ id: n.id, enabled: game.generatorEnabled(n), active: game.flow.nodes.get(n.id)?.active })),
  }
}
Object.assign(window, { solveHarness: { game, useStudio, useUI, draw, drawNested, report, saveCurrent, stage: () => { const id = game.addNode('sigil', 0, 0, useStudio.getState().designId); saveNow(); return id }, resetCounts: () => { counters.geometry = counters.curve = counters.discoveries = 0 } } })
function Fixture() {
  useGameChange(true)
  const view = useUI(s => s.view)
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <div><button onClick={() => useUI.getState().setView(view === 'studio' ? 'blueprint' : 'studio')}>切换页面</button></div>
    <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>{view === 'studio' ? <Studio /> : <ReactFlowProvider><BlueprintDisplayProvider g={game}>
      {game.state.blueprint.nodes.filter(n => n.type === 'sigil').map(n => <SigilNode key={n.id} id={n.id} data={{ nodeId: n.id }} type="sigil" dragging={false} draggable selectable deletable isConnectable selected={false} positionAbsoluteX={0} positionAbsoluteY={0} zIndex={1} />)}
    </BlueprintDisplayProvider></ReactFlowProvider>}</div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
