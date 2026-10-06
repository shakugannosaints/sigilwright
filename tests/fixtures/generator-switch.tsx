import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import '../../src/content'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const { game } = await import('../../src/ui/runtime')
const { useUI } = await import('../../src/ui/store')
const { App } = await import('../../src/ui/App')
const { installDeviceWatch } = await import('../../src/ui/kit/device')
installDeviceWatch()
game.state.flags.started = 1
game.state.flags.altar = 1
game.state.ward = 5
game.state.research.push('r.ley')
game.state.seen.push('help.ley.tools')
game.invalidate()
const design = game.createDesign('三角生成阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
const source = game.addNode('sigil', 0, 0, design)!
const staged = game.addNode('sigil', 0, 205, design)!
game.moveNode('n1', 290, 110)
game.connect(source, 'fire', 'n1', 'in')
game.connect(staged, 'fire', 'n1', 'in')
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))
Object.assign(window, { __generatorFixture: { game, source, staged, design, useUI } })
function Fixture() {
  useEffect(() => {
    const timer = window.setTimeout(() => useUI.getState().setView('blueprint'), 100)
    return () => window.clearTimeout(timer)
  }, [])
  return <App />
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
