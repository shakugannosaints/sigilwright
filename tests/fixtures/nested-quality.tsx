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
function pixelDifference(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let channels = 0, maxDelta = 0, totalDelta = 0, maxAlphaDelta = 0, maxOnDark = 0
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) channels++; maxDelta = Math.max(maxDelta, d); totalDelta += d }
  const dark = [11, 14, 26]
  for (let i = 0; i < a.length; i += 4) {
    maxAlphaDelta = Math.max(maxAlphaDelta, Math.abs(a[i + 3] - b[i + 3]))
    for (let c = 0; c < 3; c++) {
      const one = (a[i + c] * a[i + 3] + dark[c] * (255 - a[i + 3])) / 255
      const two = (b[i + c] * b[i + 3] + dark[c] * (255 - b[i + 3])) / 255
      maxOnDark = Math.max(maxOnDark, Math.abs(one - two))
    }
  }
  return { channels, maxDelta, meanDelta: totalDelta / a.length, maxAlphaDelta, maxOnDark }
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
    // Repeated pixel comparisons must not switch GPU/CPU readback backends mid-run.
    const contexts = canvases.current.map(c => c!.getContext('2d', { willReadFrequently: true })!)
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
      const request = { plan: packNestedPaint(plan), view: { width: size, height: size, ox: size / 2, oy: size / 2, ppu, dpr: 1 }, ink: A.fallbackInk, opacity: .55, stroke: 1 }
      const painted = await client.render(request)
      contexts[2].clearRect(0, 0, size, size)
      for (const { tile, blob } of painted.tiles) { const image = await createImageBitmap(blob); contexts[2].drawImage(image, tile.x, tile.y, tile.width, tile.height); image.close() }
      cancelAnimationFrame(raf); observer.disconnect()
      const sorted = frames.slice(1).sort((a, b) => a - b)
      const original = stats(contexts[0]), bitmap = stats(contexts[1]), direct = stats(contexts[2])
      const totalMs = performance.now() - start, coldPixels = contexts[2].getImageData(0, 0, size, size).data
      const warm = await client.render(request)
      const pngEqual = (await Promise.all(warm.tiles.map(async ({ blob }, i) => {
        const a = new Uint8Array(await blob.arrayBuffer()), b = new Uint8Array(await painted.tiles[i].blob.arrayBuffer())
        return a.length === b.length && a.every((v, j) => v === b[j])
      }))).every(Boolean)
      contexts[2].clearRect(0, 0, size, size)
      for (const { tile, blob } of warm.tiles) { const image = await createImageBitmap(blob); contexts[2].drawImage(image, tile.x, tile.y, tile.width, tile.height); image.close() }
      const warmPixels = contexts[2].getImageData(0, 0, size, size).data
      const reuse = { compiledPaths: warm.stats.compiledPaths, drawsEqual: warm.stats.paths === painted.stats.paths, pngEqual,
        difference: pixelDifference(warmPixels, coldPixels) }
      // A fresh Worker distinguishes path-cache changes from raster backend variance.
      const freshClient = new NestedTileClient()
      let repeat
      try {
        const fresh = await freshClient.render(request)
        contexts[2].clearRect(0, 0, size, size)
        for (const { tile, blob } of fresh.tiles) { const image = await createImageBitmap(blob); contexts[2].drawImage(image, tile.x, tile.y, tile.width, tile.height); image.close() }
        const pixels = contexts[2].getImageData(0, 0, size, size).data
        repeat = { compiledPaths: fresh.stats.compiledPaths, drawsEqual: fresh.stats.paths === painted.stats.paths,
          vsCold: pixelDifference(pixels, coldPixels), vsWarm: pixelDifference(pixels, warmPixels) }
      } finally { freshClient.dispose() }
      setResult({ original: { ...original, ms: vectorMs }, bitmap: { ...bitmap, ms: bitmapMs }, direct: { ...direct, ...painted.stats, totalMs },
        reuse, repeat,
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
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
