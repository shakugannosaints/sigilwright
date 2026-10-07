import '../../src/content'
import { createRoot, type Root } from 'react-dom/client'
import { memo, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { analyze } from '../../src/core/sigil/analyze'
import { game, replaceGame } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import { useDevice } from '../../src/ui/kit/device'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

replaceGame(new Game())
game.state.ward = 6
game.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.invalidate()
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useUI.getState().resumeStudio()
useDevice.getState().setPref('desktop')

function seed(dense = false) {
  let doc = addShape(emptyDoc(), 'tri', { cx: -.25, cy: 0, R: .35, rot: Math.PI / 2 }).doc
  doc = addShape(doc, 'circle', { cx: .45, cy: .3, r: .25 }, { guide: true }).doc
  doc = addShape(doc, 'segment', { x1: -.65, y1: -.6, x2: .65, y2: -.6 }, { guide: true }).doc
  if (dense) for (let i = 0; i < 26; i++) doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .45 + i * .012 }, { guide: true }).doc
  const st = useStudio.getState()
  st.setGuideVisibility(true)
  st.commit(doc, [])
  st.set({ name: '辅助线显隐验证', labelsPinned: true })
  st.setTool('select')
}
seed()

// Diagnostic reads of hover/hints must not force the whole editor to rerender.
const FixtureStudio = memo(Studio)

function Fixture() {
  const st = useStudio(), [phone, setPhone] = useState(false), [proof, setProof] = useState('')
  return <main style={{ height: '100vh', width: phone ? 390 : '100%', margin: 'auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
    <header style={{ padding: 8 }}>
      <button className="btn sm" onClick={() => seed()}>准备简单阵图</button>
      <button className="btn sm" onClick={() => seed(true)}>准备密集阵图</button>
      <button className="btn sm" onClick={() => { setPhone(!phone); useDevice.getState().setPref(phone ? 'desktop' : 'mobile') }}>切换手机布局</button>
      <button className="btn sm" onClick={() => {
        const a = analyze(st.doc, game.ctx())
        setProof(JSON.stringify({ load: a.load, total: a.total, output: a.output, shapes: st.doc.shapes, undo: st.undo.length }))
      }}>记录几何与判定</button>
      <pre data-testid="guide-state" style={{ fontSize: 11, margin: 3, whiteSpace: 'pre-wrap' }}>{JSON.stringify({ showGuides: st.showGuides,
        shapes: st.doc.shapes.length, guides: st.doc.shapes.filter(s => s.guide).length, selection: st.selection, undo: st.undo.length, phone })}</pre>
      {proof && <details open><summary>几何与判定</summary><pre data-testid="guide-proof" style={{ fontSize: 10, maxHeight: 70, overflow: 'auto' }}>{proof}</pre></details>}
    </header>
    <div style={{ position: 'relative', minHeight: 0, minWidth: 0 }}><FixtureStudio /></div><TipLayer />
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
