import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import code from './moving-squares-player-code.txt?raw'
import { importDesignPackage } from '../../src/core/save/designPackage'
import { R } from '../../src/core/registry'
import { game } from '../../src/ui/runtime'
import { moveShapes } from '../../src/core/sigil/ops'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { usePreview } from '../../src/ui/studio/usePreview'
import { StudioCanvas } from '../../src/ui/studio/StudioCanvas'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'

const doc = importDesignPackage(code).designs[0].doc, ids = doc.shapes.slice(27).map(s => s.id)
game.state.ward = 6
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.invalidate()
game.ctx().capacity = 200; game.ctx().precision = .005
useUI.setState(s => ({ settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false, sfx: 0 } }))
useStudio.setState({ doc, savedDoc: doc, selection: [], tool: 'select' })
let calls = 0, analysisMs = 0
const analyze = game.analyzeDoc.bind(game)
game.analyzeDoc = (...args) => { calls++; const start = performance.now(); const a = analyze(...args); analysisMs += performance.now() - start; return a }

function Fixture() {
  const draft = useStudio(s => s.doc), result = usePreview(draft)
  const selection = useStudio(s => s.selection)
  const [status, setStatus] = useState('就绪'), [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true); calls = 0; analysisMs = 0
    const start = performance.now(), intervals: number[] = []
    let previous = start
    for (let i = 0; i < 60; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(now => { intervals.push(now - previous); previous = now; resolve() }))
      useStudio.getState().live(moveShapes(doc, ids, { x: .025 * Math.sin(i / 7), y: .025 * Math.cos(i / 7) }))
    }
    setStatus(JSON.stringify({ frames: 60, ms: Math.round(performance.now() - start), synchronousCalls: calls,
      synchronousMs: Math.round(analysisMs), maxFrameMs: Math.round(Math.max(...intervals.slice(1))) }))
    setBusy(false)
  }
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ padding: 8 }}>
      <button className="btn" disabled={busy} onClick={() => useStudio.getState().select(ids)}>选择右侧组合</button>
      <button className="btn" disabled={busy} onClick={() => void run()}>连续移动诊断</button>
      <output data-testid="result">{status}</output>
      <span data-testid="probe">{JSON.stringify({ background: result.background, pending: result.pending,
        analysisShapes: result.analysis.features.shapes.length, selected: selection.length, cx: draft.shapes[27].p.cx })}</span>
    </header>
    <div className="studio-stage" style={{ flex: 1, minHeight: 0 }}><StudioCanvas analysis={result.analysis} fitTick={0} /></div>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
