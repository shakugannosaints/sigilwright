import { createRoot } from 'react-dom/client'
import { useRef, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../../src/content'
import { nestedPattern } from './nested-pattern'
import { buildNestedDrawing } from '../../src/ui/sigil/nested'
import { NestedContents, packNestedPaint, setDesignLookup } from '../../src/ui/sigil/render'
import { BitmapContents, nestedBitmaps, svgImage } from '../../src/ui/sigil/bitmap'
import { SIGIL_COLOR_TOKENS, SIGIL_APPEARANCE as A } from '../../src/ui/sigil/appearance'
import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/materials.css'

const size = 360, extent = 1.25, ppu = size / (2 * extent)
const query = new URLSearchParams(location.search)
function stats(ctx: CanvasRenderingContext2D) {
  const data = ctx.getImageData(0, 0, size, size).data
  let empty = 0, sum = 0, edge = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4 + 3, a = data[i]
    sum += a; if (!a) empty++
    if (x + 1 < size) edge += Math.abs(a - data[i + 4])
    if (y + 1 < size) edge += Math.abs(a - data[i + size * 4])
  }
  return { empty, meanAlpha: sum / (size ** 2 * 255), edgeContrast: edge / (2 * size * (size - 1) * 255) }
}
async function draw(ctx: CanvasRenderingContext2D, href: string) {
  const img = new Image(); img.src = href; await img.decode(); ctx.clearRect(0, 0, size, size); ctx.drawImage(img, 0, 0)
}
function Fixture() {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const [result, setResult] = useState<unknown>(), [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    const { g, id } = nestedPattern(2, query.has('rays'))
    const doc = g.state.designs[id].doc
    setDesignLookup(key => g.state.designs[key]?.doc)
    const plan = buildNestedDrawing(doc.shapes, key => g.state.designs[key]?.doc, [id])
    const css = getComputedStyle(document.documentElement), colors = new Map(SIGIL_COLOR_TOKENS.map(k => [k, css.getPropertyValue(k).trim()]))
    const wrap = (children: React.ReactNode) => <svg width={size} height={size} viewBox={`${-extent} ${-extent} ${2 * extent} ${2 * extent}`}><g transform="scale(1,-1)" fill="none" strokeLinecap="round" strokeLinejoin="round">{children}</g></svg>
    const contexts = canvases.current.map(c => c!.getContext('2d')!)
    const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null
    const before = heap()
    const t0 = performance.now()
    await draw(contexts[0], svgImage(renderToStaticMarkup(wrap(<NestedContents shapes={doc.shapes} stack={[id]} />)), colors))
    const vectorMs = performance.now() - t0, t1 = performance.now()
    const layers = await nestedBitmaps(plan, colors, { ppu, opacity: .55, version: 'quality' })
    await draw(contexts[1], svgImage(renderToStaticMarkup(wrap(<BitmapContents layers={layers} />)), colors))
    const bitmapMs = performance.now() - t1
    const frames: number[] = [], longs: number[] = []
    let raf = 0, last = performance.now()
    const frame = (at: number) => { frames.push(at - last); last = at; raf = requestAnimationFrame(frame) }
    raf = requestAnimationFrame(frame)
    const observer = new PerformanceObserver(list => longs.push(...list.getEntries().map(e => e.duration)))
    observer.observe({ type: 'longtask' })
    const client = new NestedTileClient(), start = performance.now()
    try {
      const painted = await client.render({ plan: packNestedPaint(plan), view: { width: size, height: size, ox: size / 2, oy: size / 2, ppu, dpr: 1 }, ink: A.fallbackInk, opacity: .55, stroke: 1 })
      contexts[2].clearRect(0, 0, size, size)
      for (const { tile, blob } of painted.tiles) { const image = await createImageBitmap(blob); contexts[2].drawImage(image, tile.x, tile.y, tile.width, tile.height); image.close() }
      cancelAnimationFrame(raf); observer.disconnect()
      const sorted = frames.slice(1).sort((a, b) => a - b)
      const original = stats(contexts[0]), bitmap = stats(contexts[1]), direct = stats(contexts[2])
      setResult({ original: { ...original, ms: vectorMs }, bitmap: { ...bitmap, ms: bitmapMs }, direct: { ...direct, ...painted.stats, totalMs: performance.now() - start },
        compare: { meanAlphaError: Math.abs(direct.meanAlpha - original.meanAlpha), retainedEdgeContrast: direct.edgeContrast / original.edgeContrast, oldRetainedEdgeContrast: bitmap.edgeContrast / original.edgeContrast },
        frames: { count: sorted.length, p95: sorted[Math.floor(sorted.length * .95)], max: sorted.at(-1), longTasks: longs }, heapBefore: before, heapAfter: heap(), dpr: devicePixelRatio, userAgent: navigator.userAgent })
    } catch (error) { setResult({ error: String(error) }) } finally { client.dispose(); setBusy(false) }
  }
  return <main style={{ height: '100vh', overflow: 'auto', padding: 24 }}>
    <h2>原始矢量 · 旧分层位图 · Worker 直接绘制</h2>
    <p>相同三层旋转与偏心几何，原线宽与透明度。{query.has('rays') ? '包含界外起点的射线淡出。' : '保留密集中心的真实空隙。'}</p>
    <button className="btn" onClick={() => void run()} disabled={busy}>{busy ? '测量中' : '开始对照测量'}</button>
    <div style={{ display: 'flex', gap: 24, marginTop: 20 }}>{['原始矢量', '旧分层位图', '直接绘制'].map((label, i) => <section key={label}><p>{label}</p><canvas ref={c => { canvases.current[i] = c }} width={size} height={size} style={{ width: size, height: size }} /></section>)}</div>
    <pre data-testid="quality-results" style={{ userSelect: 'text' }}>{JSON.stringify(result, null, 2)}</pre>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
