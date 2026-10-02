import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useState } from 'react'
import '../../src/content'
import { nestedPattern } from './nested-pattern'
import { curvesPath, shapeGeom, LegacyNestedBitmapContents, NestedBitmapContents, setDesignLookup } from '../../src/ui/sigil/render'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/materials.css'

const { g, id } = nestedPattern()
setDesignLookup(key => g.state.designs[key]?.doc)
const original = g.state.designs[id].doc.shapes
const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const summary = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b)
  return { count: v.length, median: v[Math.floor(v.length / 2)] ?? 0, p95: v[Math.floor(v.length * .95)] ?? 0, max: v.at(-1) ?? 0 }
}
function Fixture() {
  const [mode, setMode] = useState<'legacy' | 'current'>('current')
  const [shapes, setShapes] = useState(original), [camera, setCamera] = useState({ zoom: 1, x: 0, y: 0 })
  const [busy, setBusy] = useState(false), [rows, setRows] = useState<unknown[]>([])
  const ppu = 270 * camera.zoom, ox = 440 + camera.x, oy = 310 + camera.y
  const run = async (nextMode: typeof mode, motion: 'edit' | 'camera') => {
    setBusy(true)
    flushSync(() => { setMode(nextMode); setShapes(original); setCamera({ zoom: 1, x: 0, y: 0 }) })
    const ready = performance.now()
    while (performance.now() - ready < 15000) {
      await pause(100)
      if (nextMode === 'legacy' ? document.querySelectorAll('#probe image').length > 0 : document.querySelector('#probe [data-state="ready"]')) break
    }
    const frames: number[] = [], handlers: number[] = [], longs: number[] = [], counts: number[] = []
    const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null
    const before = heap(), settleMs = performance.now() - ready
    const observer = new PerformanceObserver(list => longs.push(...list.getEntries().map(e => e.duration)))
    observer.observe({ type: 'longtask' })
    let last = performance.now(), i = 0
    await new Promise<void>(resolve => {
      const step = (now: number) => {
        if (i) frames.push(now - last)
        last = now
        const begin = performance.now()
        flushSync(() => {
          if (motion === 'edit') setShapes(original.map((s, j) => j ? s : { ...s, p: { ...s.p, cx: s.p.cx + .06 * Math.sin(i / 12), rot: s.p.rot + i * .002 } }))
          else setCamera({ zoom: 1 + .18 * Math.sin(i / 20), x: 20 * Math.sin(i / 15), y: 10 * Math.cos(i / 15) })
        })
        handlers.push(performance.now() - begin)
        counts.push(document.querySelectorAll('#probe image').length)
        if (++i < 120) requestAnimationFrame(step); else resolve()
      }
      requestAnimationFrame(step)
    })
    observer.disconnect()
    const finished = performance.now()
    while (performance.now() - finished < 15000 && nextMode === 'current' && !document.querySelector('#probe [data-state="ready"]')) await pause(100)
    setRows(prev => [...prev, { mode: nextMode, motion, settleMs, frames: summary(frames), handlerMs: summary(handlers), longTasks: longs,
      missingImageFrames: counts.filter(n => n === 0).length, refineMs: performance.now() - finished,
      ready: nextMode === 'legacy' || !!document.querySelector('#probe [data-state="ready"]'),
      heapBefore: before, heapAfter: heap(), dpr: devicePixelRatio, viewport: [innerWidth, innerHeight],
      retainedPixels: document.querySelector('[data-pixels]')?.getAttribute('data-pixels') ?? null }])
    setBusy(false)
  }
  const Renderer = mode === 'legacy' ? LegacyNestedBitmapContents : NestedBitmapContents
  return <main style={{ height: '100vh', overflow: 'auto', padding: 16 }}>
    <div style={{ display: 'flex', gap: 8 }}>{(['legacy','current'] as const).flatMap(m => (['edit','camera'] as const).map(action => <button className="btn" key={m + action} disabled={busy} onClick={() => void run(m, action)}>{m} · {action}</button>))}</div>
    <svg id="probe" width={880} height={620} style={{ background: '#151817' }}>
      <g transform={`translate(${ox} ${oy}) scale(${ppu} ${-ppu})`} fill="none">
        {shapes.map(s => <path key={s.id} d={curvesPath(shapeGeom(s.prim, s.p)!.curves)} stroke="var(--ink)" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />)}
        <Renderer shapes={shapes} selfId={id} ppu={ppu} viewport={{ width: 880, height: 620, ox, oy }} />
      </g>
    </svg>
    <pre data-testid="interaction-results" style={{ userSelect: 'text' }}>{JSON.stringify(rows, null, 2)}</pre>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
