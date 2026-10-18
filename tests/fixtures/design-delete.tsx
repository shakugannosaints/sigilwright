import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio, deleteStudioDesign } from '../../src/ui/studio/Studio'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g = new Game()
g.state.ward = 3; g.state.research = ['r.sub']; g.invalidate()
const child = g.createDesign('待删子阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
const parent = g.createDesign('受影响母阵', addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .5, rot: 0 }).doc)
replaceGame(g)
useUI.setState(s => ({ view: 'studio', studioDesign: parent, settings: { ...s.settings, guide: false, music: 0, sfx: 0, reduceMotion: true } }))
useStudio.getState().load(parent)
installDeviceWatch()
Object.assign(window, { deleteReview: { game, child, parent, useUI, useStudio } })
createRoot(document.getElementById('root')!).render(<main style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
  <button className="btn" style={{ flex: 'none' }} onClick={() => deleteStudioDesign(child)}>删除测试子阵</button>
  <div style={{ flex: 1, minHeight: 0, position: 'relative' }}><Studio /></div>
  <Modals /><TipLayer />
</main>)
