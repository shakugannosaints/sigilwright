import { useEffect, useMemo, useRef, useState } from 'react'
import { SIGIL_APPEARANCE as A } from './appearance'
import { NestedTileClient } from './tile-client'
import type { PaintPlan, PaintStats, PaintTile, PaintView } from './tile-plan'

interface Frame { view: PaintView; tiles: { tile: PaintTile; url: string }[]; stats: PaintStats }
function release(frame?: Frame) { frame?.tiles.forEach(t => URL.revokeObjectURL(t.url)) }

export function TiledNested({ plan, view, ink, onError, renderer = 'worker', timeoutMs }: { plan: PaintPlan; view: PaintView; ink: string; onError: () => void; renderer?: string; timeoutMs?: number }) {
  const client = useRef<NestedTileClient | null>(null)
  const retained = useRef<Frame | undefined>(undefined)
  const owned = useRef(new Set<Frame>())
  const [frame, setFrame] = useState<Frame>()
  const [pending, setPending] = useState(false)
  const viewKey = JSON.stringify(view)
  // Keeps one decoded frame and one replacement, rather than a growing tile
  // history. React commits the complete replacement before old URLs are freed.
  useEffect(() => {
    try { client.current = new NestedTileClient() } catch { onError() }
    return () => { client.current?.dispose(); client.current = null; owned.current.forEach(release); owned.current.clear() }
  }, [onError])
  useEffect(() => {
    const abort = new AbortController()
    setPending(true)
    const timer = window.setTimeout(() => {
      void client.current?.render({ plan, view, ink, opacity: A.nestedOpacity, stroke: 1 }, abort.signal, timeoutMs).then(async result => {
        if (abort.signal.aborted) return
        const next: Frame = { ...result, view, tiles: result.tiles.map(t => ({ tile: t.tile, url: URL.createObjectURL(t.blob) })) }
        owned.current.add(next)
        // Keep the old SVG images until every replacement has decoded. Receiving
        // PNG bytes alone does not mean the browser can paint them this frame.
        const images = next.tiles.map(t => { const image = new Image(); image.src = t.url; return image })
        const discard = () => { images.forEach(image => { image.src = '' }); release(next); owned.current.delete(next) }
        abort.signal.addEventListener('abort', discard, { once: true })
        try { await Promise.all(images.map(image => image.decode())) }
        catch (error) { discard(); throw error }
        finally { abort.signal.removeEventListener('abort', discard) }
        if (abort.signal.aborted) { discard(); return }
        setFrame(next); setPending(false)
      }).catch(error => { if (!abort.signal.aborted && error?.name !== 'AbortError') { console.warn('[preview] direct drawing', error); onError() } })
    }, 60)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [plan, viewKey, ink, onError, timeoutMs])
  useEffect(() => {
    release(retained.current)
    if (retained.current) owned.current.delete(retained.current)
    retained.current = frame
  }, [frame])
  const tiles = useMemo(() => frame?.tiles.map(({ tile, url }) => <image key={`${tile.x},${tile.y}`} href={url}
    x={tile.x} y={tile.y} width={tile.width} height={tile.height} />), [frame])
  if (!frame) return <g data-nested-renderer={renderer} data-state="pending" />
  // The last complete frame follows the live camera immediately. Original
  // editable outlines / handles remain SVG while detail refines in the Worker.
  const v = frame.view
  return <g data-nested-renderer={renderer} data-state={pending ? 'refining' : 'ready'}
    data-paint-ms={frame.stats.ms.toFixed(2)} data-paint-paths={frame.stats.paths} data-pixels={frame.stats.pixels}
    data-compiled-paths={frame.stats.compiledPaths}
    transform={`translate(${-v.ox / v.ppu} ${v.oy / v.ppu}) scale(${1 / v.ppu} ${-1 / v.ppu})`} pointerEvents="none">
    {tiles}
  </g>
}
