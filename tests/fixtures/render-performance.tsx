import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { R } from '../../src/core/registry'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { buildFeatures } from '../../src/core/sigil/features'
import { symmetryGeometry } from '../../src/core/sigil/symmetry-geometry'
import { analyze } from '../../src/core/sigil/analyze'
import { findResonance } from '../../src/core/sigil/resonance'
import { serialize } from '../../src/core/save/save'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { buildSnapIndex, snapPoint } from '../../src/ui/studio/snap'
import { packPreview, unpackPreview } from '../../src/ui/studio/preview'
import { usePreview } from '../../src/ui/studio/usePreview'
import { StudioCanvas } from '../../src/ui/studio/StudioCanvas'
import { AnalysisPanel } from '../../src/ui/studio/AnalysisPanel'
import { thumbBitmap, nestedBitmaps } from '../../src/ui/sigil/bitmap'
import { buildNestedDrawing } from '../../src/ui/sigil/nested'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/materials.css'

// Isolated storage and no runtime loop: all data is synthetic, never a player save.
game.state.ward = 4
for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
game.invalidate('stats')
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
type Kind = 'ray' | 'radial' | 'random' | 'parallel'
function fixture(kind: Kind, n: number): SigilDoc {
  let seed = 74123
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  return { ...emptyDoc(), shapes: Array.from({ length: n }, (_, i) => {
    const a = 2 * Math.PI * i / n
    const p: Record<string, number> = kind === 'ray' ? { x: 0, y: 0, a }
      : kind === 'radial' ? { x1: 0, y1: 0, x2: .9 * Math.cos(a), y2: .9 * Math.sin(a) }
        : kind === 'parallel' ? { x1: -.65, y1: -.65 + 1.3 * i / n, x2: .65, y2: -.65 + 1.3 * i / n }
          : { x1: rand() * 1.2 - .6, y1: rand() * 1.2 - .6, x2: rand() * 1.2 - .6, y2: rand() * 1.2 - .6 }
    return { id: `s${i + 1}`, seq: i + 1, prim: kind === 'ray' ? 'ray' : 'segment', p }
  }) }
}
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const round = (n: number) => Math.round(n * 100) / 100
const summary = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b)
  return { count: xs.length, median: round(sorted[Math.floor(sorted.length / 2)] ?? 0), p95: round(sorted[Math.floor(sorted.length * .95)] ?? 0), max: round(sorted.at(-1) ?? 0) }
}
function timed<T>(fn: () => T): [T, number] { const t = performance.now(); const value = fn(); return [value, round(performance.now() - t)] }
let latest: ReturnType<typeof usePreview>
function Drawing() {
  const doc = useStudio(s => s.doc)
  const result = usePreview(doc)
  latest = result
  return <div className="studio-body" style={{ flex: 1, minHeight: 0 }}><div className="studio-col"><div className="studio-stage"><StudioCanvas analysis={result.analysis} fitTick={0} /></div></div><AnalysisPanel analysis={result.analysis} pending={result.pending} /></div>
}
function Fixture() {
  const [busy, setBusy] = useState(false), [status, setStatus] = useState('就绪')
  const [kind, setKind] = useState<Kind>('ray'), [count, setCount] = useState(360)
  const [mask, setMask] = useState(true), [snap, setSnap] = useState(true)
  const [rows, setRows] = useState<unknown[]>([])
  const append = (row: unknown) => setRows(prev => [...prev, row])
  const auxiliary = async () => {
    setBusy(true); setStatus('缓存与位图检查中')
    const doc = fixture('ray', 360), id = game.createDesign('性能测试', doc)
    const [analysis, coldAnalysisMs] = timed(() => game.analysisFor(id)!)
    const [, warmAnalysisMs] = timed(() => game.analysisFor(id))
    const colors = new Map(['--gold', '--ley', '--fire', '--earth', '--water', '--air', '--aether'].map(k => [k, getComputedStyle(document.documentElement).getPropertyValue(k).trim()]))
    const start = performance.now()
    const thumb = await thumbBitmap({ doc, analysis, size: 128 }, () => undefined, colors)
    const thumbMs = round(performance.now() - start)
    const shapes = Array.from({ length: 4 }, (_, i) => ({ id: `sub${i}`, seq: i + 1, prim: 'sub', p: { cx: i * .1, cy: 0, r: .4, rot: 0, did: Number(id.slice(1)) } }))
    const plan = buildNestedDrawing(shapes, key => game.state.designs[key]?.doc)
    const before = performance.now()
    const layers = await nestedBitmaps(plan, colors, { ppu: 200, opacity: .55, version: game.designsKey() })
    const nestedColdMs = round(performance.now() - before), warm = performance.now()
    await nestedBitmaps(plan, colors, { ppu: 200, opacity: .55, version: game.designsKey() })
    append({ mode: 'auxiliary', coldAnalysisMs, warmAnalysisMs, thumbMs, thumbPixels: thumb.pixels,
      nestedColdMs, nestedWarmMs: round(performance.now() - warm), layers: layers.length, uniqueImages: new Set(layers.map(l => l.bitmap.href)).size,
      serializeMs: timed(() => serialize(game.state))[1] })
    setStatus('缓存与位图完成'); setBusy(false)
  }
  const cpu = async () => {
    setBusy(true); setStatus('CPU 检查中')
    const ctx = game.ctx()
    for (const k of ['parallel', 'random', 'radial', 'ray'] as const) for (const n of [90, 180, 360]) {
      await pause(100)
      const doc = fixture(k, n)
      const [f, featureMs] = timed(() => buildFeatures(doc, ctx))
      const [, symmetryMs] = timed(() => symmetryGeometry([...f.src.values()], ctx, new Map(f.active.map(s => [s.id, s.geom]))))
      const ruleTimes: Record<string, number> = {}
      const restores: (() => void)[] = []
      for (const rule of R.rules.all()) {
        const original = rule.evaluate
        rule.evaluate = (...args) => { const [value, ms] = timed(() => original(...args)); ruleTimes[rule.id] = ms; return value }
        restores.push(() => { rule.evaluate = original })
      }
      let analysis: ReturnType<typeof analyze>, analyzeMs: number
      try { [analysis, analyzeMs] = timed(() => analyze(doc, ctx)) } finally { restores.forEach(r => r()) }
      const [, hintsMs] = timed(() => findResonance(doc, ctx, analysis!))
      const [idx, snapIndexMs] = timed(() => buildSnapIndex(doc))
      const queries = [{ x: .012, y: .012 }, { x: .04, y: 0 }, { x: .1, y: .05 }, { x: .8, y: .2 }]
      const snaps = queries.map(p => {
        const times: number[] = []
        for (let i = 0; i < 20; i++) times.push(timed(() => snapPoint(p, idx, { radius: .035, angles: [] }))[1])
        return { p, ...summary(times) }
      })
      const [packed, packMs] = timed(() => packPreview(1, analysis!))
      const [, unpackMs] = timed(() => unpackPreview(packed))
      const [, cloneMs] = timed(() => structuredClone(packed))
      const [, snapshotMs] = timed(() => serialize(game.state))
      append({ kind: k, n, active: f.active.length, points: f.points.length, featureMs, symmetryMs, analyzeMs: analyzeMs!, hintsMs,
        topRules: Object.entries(ruleTimes).sort((a, b) => b[1] - a[1]).slice(0, 5), snapIndexMs, snaps, packMs, unpackMs, cloneMs, snapshotMs })
      setStatus(`${k} / ${n} 完成`)
    }
    setStatus('CPU 完成'); setBusy(false)
  }
  const ui = async (mode: 'idle' | 'pointer' | 'edit') => {
    setBusy(true); setStatus(`${mode} 检查中`)
    const doc = fixture(kind, count)
    useStudio.setState({ doc, savedDoc: doc, selection: [], tool: 'segment', snap, showLabels: false })
    const loaded = performance.now()
    await pause(100)
    while (latest.pending && performance.now() - loaded < 60000) await pause(50)
    const settleMs = round(performance.now() - loaded), settled = !latest.pending
    await pause(300)
    const frames: number[] = [], handlers: number[] = [], longs: number[] = []
    const observer = new PerformanceObserver(list => list.getEntries().forEach(e => longs.push(e.duration)))
    observer.observe({ type: 'longtask', buffered: false })
    let prev = performance.now(), steps = 0
    await new Promise<void>(resolve => {
      const frame = (at: number) => {
        frames.push(at - prev); prev = at
        const canvas = document.querySelector('.studio-canvas')!
        const rect = canvas.getBoundingClientRect(), base = Math.min(rect.width, rect.height) * .42
        const began = performance.now()
        if (mode === 'pointer') canvas.querySelector('svg')!.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse',
          clientX: rect.left + rect.width / 2 + (.01 + .015 * Math.sin(steps * .3)) * base,
          clientY: rect.top + rect.height / 2 - (.015 + .015 * Math.cos(steps * .3)) * base }))
        if (mode === 'edit') useStudio.getState().live({ ...doc, shapes: doc.shapes.map((s, i) => i === 0
          ? { ...s, p: { ...s.p, ...(s.prim === 'ray' ? { a: s.p.a + .001 * steps } : { x2: s.p.x2 + .001 * steps }) } } : s) })
        handlers.push(performance.now() - began)
        if (++steps < 120) requestAnimationFrame(frame); else resolve()
      }
      requestAnimationFrame(frame)
    })
    await pause(100); observer.disconnect()
    append({ mode, kind, n: count, mask, snap, settleMs, settled, frames: summary(frames.slice(1)), framesOver33: frames.filter(t => t > 33.4).length,
      handlerMs: summary(handlers), longTasks: summary(longs), nodes: document.querySelectorAll('.studio-canvas svg *').length,
      masks: document.querySelectorAll('.studio-canvas mask').length, points: latest.analysis.features.points.length,
      viewport: [innerWidth, innerHeight], dpr: devicePixelRatio, userAgent: navigator.userAgent })
    setStatus('UI 完成'); setBusy(false)
  }
  return <main style={{ height: '100vh', display: 'flex', flexDirection: 'column' }} className="reduce-motion">
    {!mask && <style>{'.studio-canvas path { mask: none !important; }'}</style>}
    <header style={{ padding: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <select aria-label="图形" disabled={busy} value={kind} onChange={e => setKind(e.target.value as Kind)}>{(['ray', 'radial', 'random', 'parallel'] as const).map(k => <option key={k}>{k}</option>)}</select>
      <select aria-label="数量" disabled={busy} value={count} onChange={e => setCount(Number(e.target.value))}>{[90, 180, 360, 720].map(n => <option key={n}>{n}</option>)}</select>
      <label><input type="checkbox" disabled={busy} checked={mask} onChange={e => setMask(e.target.checked)} />射线遮罩</label>
      <label><input type="checkbox" disabled={busy} checked={snap} onChange={e => setSnap(e.target.checked)} />吸附</label>
      <button disabled={busy} onClick={() => void cpu()}>CPU 检查</button>
      <button disabled={busy} onClick={() => void auxiliary()}>缓存与位图</button>
      {(['idle', 'pointer', 'edit'] as const).map(mode => <button disabled={busy} key={mode} onClick={() => void ui(mode)}>{mode}</button>)}
      <output data-testid="status">{status}</output>
    </header>
    <Drawing />
    <details open style={{ maxHeight: 180, overflow: 'auto' }}><summary>诊断结果</summary><pre data-testid="results">{JSON.stringify(rows, null, 2)}</pre></details>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
