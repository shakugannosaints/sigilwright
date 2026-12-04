import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SIGIL_APPEARANCE as A } from './appearance'
import { NestedTileClient } from './tile-client'
import { tileLayout, type PaintPlan, type PaintStats, type PaintView } from './tile-plan'
import { useDisplayActive } from '../kit/DisplayActivity'

interface Frame { view: PaintView; ratio: number; canvas: HTMLCanvasElement; stats: PaintStats; surface?: number }
function release(frame: Frame, client?: NestedTileClient | null) {
  if (frame.surface === undefined) frame.canvas.width = frame.canvas.height = 0
  else client?.releaseSurface(frame.surface)
  frame.canvas.dataset.released = 'true'
  frame.canvas.remove()
}
function CanvasFrame({ frame }: { frame: Frame }) {
  const holder = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { holder.current?.replaceChildren(frame.canvas) }, [frame])
  return <foreignObject x={0} y={0} width={frame.view.width} height={frame.view.height}>
    <div ref={holder} style={{ width: '100%', height: '100%', pointerEvents: 'none' }} />
  </foreignObject>
}

export function TiledNested({ plan, view, ink, onError, renderer = 'worker', timeoutMs, panning = false }: {
  plan: PaintPlan | (() => PaintPlan); view: PaintView; ink: string; onError: () => void; renderer?: string; timeoutMs?: number; panning?: boolean
}) {
  const client = useRef<NestedTileClient | null>(null)
  const retained = useRef<Frame | undefined>(undefined)
  const building = useRef<Frame | undefined>(undefined)
  const owned = useRef(new Set<Frame>())
  const [frame, setFrame] = useState<Frame>()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const active = useDisplayActive()
  const viewKey = JSON.stringify(view)
  useEffect(() => {
    try { client.current = new NestedTileClient() } catch { onError() }
    return () => { owned.current.forEach(frame => release(frame, client.current)); owned.current.clear(); client.current?.dispose(); client.current = null }
  }, [onError])
  useEffect(() => {
    // A long frame can otherwise expire the debounce while the button is
    // still down and start a GPU job in the middle of the drag.
    if (!active || panning && retained.current) return
    const abort = new AbortController()
    let next: Frame | undefined, published = false
    setPending(true)
    setFailed(false)
    const timer = window.setTimeout(() => {
      try {
        const drawing = typeof plan === 'function' ? plan() : plan
        const layout = tileLayout(view), old = retained.current
        // Style/geometry updates at the same camera replace tiles in place.
        // Keep the visible frame owned and published even if this job aborts.
        if (old?.canvas.width && JSON.stringify(old.view) === viewKey) {
          next = old; published = true
        } else {
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(Math.max(1, view.width) * layout.ratio)
          canvas.height = Math.ceil(Math.max(1, view.height) * layout.ratio)
          canvas.style.width = `${canvas.width / layout.ratio}px`; canvas.style.height = `${canvas.height / layout.ratio}px`; canvas.style.display = 'block'
          if (!client.current) throw new Error('Drawing worker unavailable')
          const surface = client.current.attachSurface(canvas)
          if (surface !== undefined) canvas.dataset.workerSurface = String(surface)
          next = { view, ratio: layout.ratio, canvas, surface, stats: { paths: 0, culled: 0, tiles: 0, pixels: layout.pixels, ms: 0 } }
        }
        const canvas = next.canvas
        building.current = next
        owned.current.add(next)
        const publish = () => { if (!abort.signal.aborted && next && !published) { published = true; setFrame(next) } }
        let painting: Promise<PaintStats>
        if (!client.current) throw new Error('Drawing worker unavailable')
        const request = { plan: drawing, view, ink, opacity: A.nestedOpacity, stroke: 1 }
        if (next.surface !== undefined) {
          painting = client.current.present(request, next.surface, published ? undefined : old?.surface, publish, abort.signal, timeoutMs)
        } else {
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('Drawing canvas unavailable')
          // Only a changed camera needs a transformed copy of the old frame.
          // Every arriving tile clears its region, including reused buffers.
          if (!published && old && old.canvas.width && old.view.ppu > 0) {
            const scale = view.ppu / old.view.ppu, ratio = old.ratio
            ctx.setTransform(layout.ratio * scale / ratio, 0, 0, layout.ratio * scale / ratio,
              (view.ox - old.view.ox * scale) * layout.ratio, (view.oy - old.view.oy * scale) * layout.ratio)
            ctx.drawImage(old.canvas, 0, 0)
          }
          ctx.resetTransform()
          painting = client.current.paint(request, (tile, bitmap) => {
            if (abort.signal.aborted || !next) return
            const x = Math.round(tile.x * layout.ratio), y = Math.round(tile.y * layout.ratio)
            ctx.clearRect(x, y, tile.pixelsW, tile.pixelsH)
            ctx.drawImage(bitmap, x, y)
            publish()
          }, abort.signal, timeoutMs)
        }
        void painting.then(stats => {
          if (abort.signal.aborted || !next) return
          next.stats = stats
          if (!published) { published = true; setFrame(next) }
          setPending(false)
        }).catch(error => {
          if (!published && next) { release(next, client.current); owned.current.delete(next) }
          if (!abort.signal.aborted && error?.name !== 'AbortError') { setPending(false); setFailed(true); console.warn('[preview] direct drawing', error); onError() }
        })
      } catch (error) {
        if (!published && next) { release(next, client.current); owned.current.delete(next) }
        if (!abort.signal.aborted) { setPending(false); setFailed(true); console.warn('[preview] canvas drawing', error); onError() }
      }
    // Wheel events can arrive a frame plus ~55 ms apart. Starting a multi-million
    // path GPU job between them stalls subsequent compositor frames even when
    // no main-thread drawImage remains. Transform the retained frame throughout
    // the gesture; begin its exact replacement after the camera becomes quiet.
    }, retained.current && JSON.stringify(retained.current.view) !== viewKey ? 180 : 60)
    return () => {
      window.clearTimeout(timer); abort.abort()
      if (!published && next) { release(next, client.current); owned.current.delete(next) }
    }
  }, [plan, viewKey, ink, onError, timeoutMs, active, panning])
  useEffect(() => {
    // React may batch away a published intermediate frame. Reclaim it too,
    // while preserving the latest in-flight buffer awaiting its first tile.
    // A reused frame settles without changing identity, so pending matters too.
    for (const previous of owned.current) if (previous !== frame && previous !== building.current) {
      release(previous, client.current); owned.current.delete(previous)
    }
    retained.current = frame
  }, [frame, pending])
  if (!frame) return <g data-nested-renderer={renderer} data-state={failed ? 'error' : 'pending'} />
  const v = frame.view
  return <g data-nested-renderer={renderer} data-state={pending ? 'refining' : 'ready'}
    data-paint-ms={frame.stats.ms.toFixed(2)} data-paint-paths={frame.stats.paths} data-pixels={frame.stats.pixels}
    data-compiled-paths={frame.stats.compiledPaths} data-first-tile-ms={frame.stats.firstTileMs}
    data-delivery-ms={frame.stats.deliveryMs} data-yield-ms={frame.stats.yieldMs}
    data-paint-backend={frame.stats.backend} data-draw-calls={frame.stats.drawCalls} data-gpu-ms={frame.stats.gpuMs}
    data-first-content-ms={frame.stats.firstContentMs}
    transform={`translate(${-v.ox / v.ppu} ${v.oy / v.ppu}) scale(${1 / v.ppu} ${-1 / v.ppu})`} pointerEvents="none">
    <CanvasFrame frame={frame} />
  </g>
}
