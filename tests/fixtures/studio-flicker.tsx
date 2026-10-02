import { createRoot, type Root } from 'react-dom/client'
import { useState } from 'react'
import { addShape, moveShapes } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { usePreview } from '../../src/ui/studio/usePreview'
import { StudioCanvas } from '../../src/ui/studio/StudioCanvas'
import { AnalysisPanel } from '../../src/ui/studio/AnalysisPanel'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/materials.css'

// No game loop, discovery animations or beforeunload save.
game.state.ward = 4
game.state.research = ['r.sub', 'r.square']
for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
game.invalidate('stats')
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
const child = game.createDesign('测试子阵', triangle())
const nested = addShape(triangle(), 'sub', { did: Number(child.slice(1)), cx: .2, cy: 0, r: .5, rot: 0 }).doc
let threshold = triangle()
for (let i = 0; i < 94; i++) threshold = addShape(threshold, 'segment', { x1: -1, y1: -.95 + i * .02, x2: -.98, y2: -.95 + i * .02 }, { guide: true }).doc
const background = addShape(threshold, 'segment', { x1: -.7, y1: -.8, x2: -.6, y2: -.8 }, { guide: true }).doc
useStudio.setState({ doc: nested, savedDoc: nested, tool: 'select', selection: [] })
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
type Sample = { time: number; images: number; cores: number; pending: boolean; analysisShapes: number; placeholders: number }

function Fixture() {
  const doc = useStudio(s => s.doc)
  const result = usePreview(doc)
  const [status, setStatus] = useState('等待诊断')
  const [busy, setBusy] = useState(false)
  const [samples, setSamples] = useState<Sample[]>([])
  const run = async (scenario: 'nested-edit' | 'nested-transform' | 'threshold' | 'panel-edit' | 'plain-edit') => {
    setBusy(true)
    const start: SigilDoc = scenario.startsWith('nested-') ? nested : scenario === 'plain-edit' ? triangle() : threshold
    useStudio.getState().live(start)
    await pause(800)
    const rows: Sample[] = [], began = performance.now()
    let running = true
    const frame = () => {
      const probe = document.getElementById('probe')!
      rows.push({ time: Math.round(performance.now() - began), images: document.querySelectorAll('.studio-canvas image').length,
        cores: Number(probe.dataset.cores), pending: probe.dataset.pending === 'true', analysisShapes: Number(probe.dataset.shapes),
        placeholders: document.querySelectorAll('.studio-analysis .an-head[role="status"]').length })
      if (running) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    if (scenario === 'threshold' || scenario === 'panel-edit') {
      useStudio.getState().live(background)
      if (scenario === 'panel-edit') {
        await pause(800)
        rows.length = 0
        for (let i = 0; i < 10; i++) { useStudio.getState().live(moveShapes(background, [background.shapes[0].id], { x: .01 * i, y: 0 })); await pause(50) }
      }
    } else for (let i = 1; i <= 10; i++) {
      useStudio.getState().live(scenario === 'nested-transform' ? { ...start, shapes: start.shapes.map(s => s.prim === 'sub'
        ? { ...s, p: { ...s.p, cx: .2 + .01 * i, r: .5 + .01 * i, rot: .1 * i } } : s) }
        : moveShapes(start, [start.shapes[0].id], { x: .01 * i, y: 0 }))
      await pause(50)
    }
    await pause(800)
    running = false
    setSamples(rows)
    setStatus(JSON.stringify({ scenario, frames: rows.length, missingImages: rows.filter(r => r.images === 0).length,
      emptyAnalysis: rows.filter(r => r.analysisShapes === 0).length, pendingFrames: rows.filter(r => r.pending).length,
      placeholderFrames: rows.filter(r => r.placeholders > 0).length, final: rows.at(-1),
      referenceTransform: document.querySelector('.studio-canvas image')?.parentElement?.getAttribute('transform') }))
    setBusy(false)
  }
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <header style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {(['nested-edit', 'nested-transform', 'threshold', 'panel-edit', 'plain-edit'] as const).map(s => <button className="btn sm" disabled={busy} key={s} onClick={() => void run(s)}>{s}</button>)}
      <button className="btn sm" disabled={busy} onClick={() => { useStudio.getState().live(triangle()); setStatus('已删除子阵') }}>删除子阵</button>
      <output data-testid="result">{status}</output>
    </header>
    <div id="probe" data-pending={result.pending} data-cores={result.analysis.cores.length} data-shapes={result.analysis.features.shapes.length} />
    <div className="studio-body" style={{ flex: 1, minHeight: 0 }}><div className="studio-col"><div className="studio-stage"><StudioCanvas analysis={result.analysis} fitTick={0} /></div></div>
      <AnalysisPanel analysis={result.analysis} pending={result.pending} />
    </div>
    <details><summary>逐帧记录</summary><pre data-testid="samples">{JSON.stringify(samples)}</pre></details>
  </main>
}
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<Fixture />)
