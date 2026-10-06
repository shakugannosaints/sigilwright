import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { replaceGame } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import { TopBar } from '../../src/ui/shell/TopBar'
import { Studio } from '../../src/ui/studio/Studio'
import { Stars } from '../../src/ui/stars/Stars'
import { Codex } from '../../src/ui/codex/Codex'
import { TipLayer } from '../../src/ui/kit/Tip'
import { installDeviceWatch } from '../../src/ui/kit/device'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Test drawings and state only: no runtime loop, autosaving or access to player saves.
const g = new Game()
g.state.ward = 6
g.state.research = R.research.all().map(r => r.id)
g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
g.state.stars = R.stars.all().map(r => r.id)
g.invalidate()
replaceGame(g)
let doc = emptyDoc()
for (let i = 0; i < 8; i++) doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .7, rot: i * Math.PI / 4 }).doc
for (const [i, prim] of ['rose', 'rose', 'arc'].entries()) {
  const p = R.primitives.must(prim).create({ x: 0, y: 0 }, { x: .65, y: .1 }, { defaultSize: .65, rot: i * .3 })
  doc = addShape(doc, prim, p).doc
}
const did = g.createDesign('重算位移回归', doc)
let nestedId: string | undefined
useUI.setState(s => ({ settings: { ...s.settings, guide: false, geometrySound: false, reduceMotion: true, music: 0, sfx: 0 } }))
useUI.getState().openStudio(did)
useStudio.getState().load(did)
useStudio.getState().set({ trial: 't.bloom' })
installDeviceWatch()

const edited = (base: SigilDoc, step: number): SigilDoc => ({ ...base,
  shapes: base.shapes.map((s, i) => i === 0 ? { ...s, p: { ...s.p, rot: (step % 2 ? .006 : -.006) } } : s),
})
const rect = (selector: string, property: 'top' | 'height') => document.querySelector(selector)?.getBoundingClientRect()[property]
const readFrame = () => ({
  stageTop: rect('.studio-stage', 'top'), stageHeight: rect('.studio-stage', 'height'),
  trialHeight: rect('.trial-bar', 'height') ?? 0, analysisHeadHeight: rect('.an-head', 'height'),
  analysisLoadTop: rect('.an-load', 'top'), panelsHeight: rect('.st-panels', 'height'),
  starChartHeight: rect('.st-chart', 'height'), forecastHeight: rect('.unity .rf-forecast', 'height'),
  ascendHeight: rect('.st-panels .ascend:not(.unity)', 'height') ?? 0,
  unityHeight: rect('.st-panels .unity', 'height') ?? 0,
  bonusScrollHeight: document.querySelector('.an-bonuses')?.scrollHeight,
  resetPanels: document.querySelectorAll('.st-panels .reforge').length,
  resetSubmitEnabled: !!document.querySelector('.st-panels .btn.primary:not(:disabled)'),
  pending: document.querySelectorAll('[aria-busy="true"]').length > 0,
  trialSubmitEnabled: !!document.querySelector('.tr-go:not(:disabled)'),
})
type Frame = ReturnType<typeof readFrame>
const summarize = (frames: Frame[]) => Object.fromEntries(Object.keys(frames[0] ?? {}).map(key => {
  const values = frames.map(f => f[key as keyof Frame]).filter((n): n is number => typeof n === 'number')
  return [key, values.length ? { min: Math.min(...values), max: Math.max(...values), delta: Math.max(...values) - Math.min(...values) } : undefined]
}))

function Fixture() {
  const view = useUI(s => s.view)
  const scale = useUI(s => s.settings.uiScale)
  const [run, setRun] = useState(0)
  const [report, setReport] = useState<Record<string, unknown>>({ status: 'ready' })
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(scale))
  }, [scale])
  useEffect(() => {
    if (!run) return
    const frames: Frame[] = [], started = performance.now()
    let raf = 0, step = 0
    setReport({ status: 'running', view })
    const sample = () => { frames.push(readFrame()); raf = requestAnimationFrame(sample) }
    raf = requestAnimationFrame(sample)
    const timer = setInterval(() => {
      step++
      if (step > 20) { clearInterval(timer); return }
      if (view === 'studio') useStudio.getState().live(edited(useStudio.getState().doc, step))
      else g.saveDesign(did, edited(g.state.designs[did].doc, step), '重算位移回归')
    }, 180)
    const finish = setTimeout(() => {
      cancelAnimationFrame(raf)
      setReport({ status: 'complete', view, elapsedMs: performance.now() - started, frames: frames.length,
        pendingFrames: frames.filter(f => f.pending).length,
        missingTrialFrames: view === 'studio' && useStudio.getState().trial ? frames.filter(f => f.trialHeight === 0).length : 0,
        pendingSubmitFrames: frames.filter(f => f.pending && f.trialSubmitEnabled).length,
        missingResetFrames: view === 'stars' ? frames.filter(f => f.resetPanels !== 3).length : 0,
        pendingResetSubmitFrames: view === 'stars' ? frames.filter(f => f.pending && f.resetSubmitEnabled).length : 0,
        metrics: summarize(frames) })
    }, 5500)
    return () => { cancelAnimationFrame(raf); clearInterval(timer); clearTimeout(finish) }
  }, [run]) // A run samples the selected production view through repeated real edits.
  return <>
    <div data-testid="jitter-controls" style={{ position: 'fixed', inset: '0 0 auto', height: 34, display: 'flex', alignItems: 'center', gap: 12, padding: '0 8px', zIndex: 100, overflowX: 'auto', whiteSpace: 'nowrap' }}>
      <button onClick={() => { useUI.getState().openStudio(did); useStudio.getState().load(did); useStudio.getState().set({ trial: 't.bloom' }) }}>试炼绘图</button>
      <button onClick={() => { useUI.getState().openStudio(did); useStudio.getState().load(did); useStudio.getState().set({ trial: undefined }) }}>自由绘图</button>
      <button onClick={() => {
        nestedId ??= g.createDesign('子阵位移回归', addShape(emptyDoc(), 'sub', { did: Number(did.slice(1)), cx: 0, cy: 0, r: .6, rot: 0 }).doc)
        useUI.getState().openStudio(nestedId); useStudio.getState().load(nestedId); useStudio.getState().set({ trial: undefined })
      }}>子阵绘图</button>
      <button onClick={() => useUI.getState().setView('stars')}>星图</button>
      <button onClick={() => useUI.getState().setView('codex')}>研究</button>
      <button onClick={() => setRun(n => n + 1)}>开始连续编辑</button>
      <label>缩放<select value={scale} onChange={e => useUI.setState(s => ({ settings: { ...s.settings, uiScale: Number(e.target.value) } }))}><option value="1">100%</option><option value="1.5">150%</option></select></label>
    </div>
    <div className={`app-root view-${view}`} style={{ top: 34 }}><TopBar /><main className="app-main">
      {view === 'studio' && <Studio />}{view === 'stars' && <Stars />}{view === 'codex' && <Codex />}
    </main><TipLayer /></div>
    <output id="jitter-report" data-status={String(report.status)} style={{ position: 'fixed', right: 8, bottom: 8, zIndex: 200, maxWidth: 310, fontSize: 10, background: '#0b0e1ae8', pointerEvents: 'none' }}>{JSON.stringify(report)}</output>
  </>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
