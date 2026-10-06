import { createRoot } from 'react-dom/client'
import { Profiler, useState } from 'react'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { Codex } from '../../src/ui/codex/Codex'
import { useTicker, useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const seeded = new Game()
seeded.state.ward = 6
seeded.state.life.reforges = 1
seeded.state.research = R.research.all().filter(r => (r.levels ?? 1) === 1).map(r => r.id)
for (const rule of R.rules.all()) seeded.state.rules[rule.id] = 'mastered'
for (let i = 0; i < 12; i++) {
  let doc = emptyDoc()
  for (let j = 0; j < 12; j++) doc = addShape(doc, 'circle', { cx: Math.cos(j) * .3, cy: Math.sin(j) * .3, r: .15 + i * .005 }).doc
  seeded.createDesign(`性能阵图 ${i + 1}`, doc)
}
game.state = seeded.state
game.invalidate()
installDeviceWatch()
useUI.setState(s => ({ settings: { ...s.settings, guide: false, sfx: 0, music: 0 } }))
let analyses = 0, savedChecks = 0, cacheMisses = 0, solveMs = 0, renders = 0, maxRenderMs = 0
const analyze = game.analyzeDoc.bind(game)
const savedAnalysis = game.analysisFor.bind(game)
game.analyzeDoc = (...args) => { const start = performance.now(); try { analyses++; return analyze(...args) } finally { solveMs += performance.now() - start } }
game.analysisFor = id => {
  savedChecks++
  if (!game.peekAnalysis(id)) cacheMisses++
  const start = performance.now()
  try { return savedAnalysis(id) } finally { solveMs += performance.now() - start }
}
function Fixture() {
  useTicker(1)
  const [clicks, setClicks] = useState(0)
  return <main style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ flex: 'none', padding: 8 }}>
      <button className="btn" onClick={() => setClicks(n => n + 1)}>响应探针</button>
      <span data-testid="probe">{clicks}</span>
      <pre data-testid="performance">{JSON.stringify({ analyses, savedChecks, cacheMisses, solveMs, renders, maxRenderMs })}</pre>
    </header>
    <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
      <Profiler id="codex" onRender={(_, __, ms) => { renders++; maxRenderMs = Math.max(maxRenderMs, ms) }}><Codex /></Profiler>
    </div><TipLayer />
  </main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => { game.analyzeDoc = analyze; game.analysisFor = savedAnalysis; root.unmount() })
