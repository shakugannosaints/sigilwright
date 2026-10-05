import { createRoot, type Root } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { replaceGame } from '../../src/ui/runtime'
import { Studio } from '../../src/ui/studio/Studio'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

replaceGame(new Game())
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
let doc = emptyDoc()
for (const [x, y, a] of [[-.6, .35, 2.7], [.5, .4, .5], [.5, -.4, -.5]]) doc = addShape(doc, 'ray', { x, y, a }).doc
doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .22, rot: 0 }).doc
useStudio.getState().commit(doc, [])
useStudio.getState().setTool('select')
useUI.getState().resumeStudio()
installDeviceWatch()

function Fixture() {
  const s = useStudio()
  const [key, setKey] = useState('')
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => setKey(`${e.key}/${e.code}`)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return <main style={{ height: '100vh', display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
    <pre data-rotation-state style={{ fontSize: 11, margin: 0, height: 48, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify({ key, selection: s.selection, phase: s.rotationPhase, center: s.rotationCenter, candidate: s.rotationCandidate, undo: s.undo.length, shapes: s.doc.shapes.map(s => ({ id: s.id, ...s.p })) })}</pre>
    <div style={{ position: 'relative', minHeight: 0 }}><Studio /></div><TipLayer />
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
