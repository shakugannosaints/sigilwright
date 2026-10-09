import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { replaceGame } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Toolbar, PropsPanel } from '../../src/ui/studio/Tools'
import { saveCurrent } from '../../src/ui/studio/Studio'
import { useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { summariesFor } from '../../src/ui/blueprint/librarySummaries'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const g = new Game()
g.state.ward = 3; g.state.research = ['r.sub']; g.invalidate(); replaceGame(g)
useUI.setState(s => ({ view: 'studio', settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useStudio.getState().load(undefined); installDeviceWatch()
function saveSolved() {
  const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
  useStudio.getState().set({ designId: undefined, name: '刚保存的子阵', doc })
  const a = g.analyzeDoc(doc)
  g.rememberDraftAnalysis(doc, undefined, a, g.geometryContextKey(), g.designsKey())
  useStudio.getState().set({ solveReady: true })
  saveCurrent()
  // Switch to a different mother canvas so the normal self-reference exclusion
  // does not hide the saved child. Library worker replies stay absent in this fixture.
  const child = useStudio.getState().designId!
  const mother = addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .5, rot: 0, did: Number(child.slice(1)) }).doc
  useStudio.getState().set({ designId: undefined, doc: mother, selection: [mother.shapes[0].id], name: '母阵' })
}
Object.assign(window, { subPickerHarness: { g, useStudio, summariesFor } })
createRoot(document.getElementById('root')!).render(<main style={{ height: '100vh' }}>
  <button onClick={saveSolved}>保存已解算子阵</button>
  <div className="studio-stage" style={{ height: 'calc(100vh - 50px)', width: '100%' }}><Toolbar /><PropsPanel /></div><TipLayer />
</main>)
