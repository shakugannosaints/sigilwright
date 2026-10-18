import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import { tileLayout, type PaintPlan, type PaintPath, type PaintStats, type PaintView, type TileResponse } from '../../src/ui/sigil/tile-plan'

/** Native pixel oracle against a separately built historical worker. */
export async function comparePainter(referenceSource: string) {
  const url = URL.createObjectURL(new Blob([referenceSource], { type: 'text/javascript' }))
  const worker = new Worker(url, { type: 'module' }), current = new NestedTileClient()
  const rows: { variant: number; changedBytes: number; directChangedBytes?: number; paths: number; referenceMs: number; currentMs: number }[] = []
  try {
    for (let variant = 0; variant < 6; variant++) {
      const paths: PaintPath[] = Array.from({ length: 18 }, (_, i) => ({
        d: `M0,0L${1.6 * Math.cos(i * .31)},${1.6 * Math.sin(i * .31)}`,
        fade: i % 5 ? { from: i % 7 ? 1.1 : .8, to: 1.65 } : null,
        ink: i % 3 ? '#e8c47a' : variant % 2 ? 'rgb(136,202,188)' : '#88cabc',
        opacity: .3 + .1 * (i % 5), width: 1.1 + (i % 2), ...(i % 4 ? {} : { dash: [3, 5] }), relativeStyle: i % 2 === 0,
      }))
      const plan: PaintPlan = { roots: [{ id: 'root', ref: 'root', c: { x: 0, y: 0 }, r: 1, rot: 0 }], definitions: [
        { key: 'root', depth: 0, extent: 2, paths, children: [
          { id: 'a', ref: 'child', c: { x: -.4, y: .1 }, r: .3, rot: .3, w: 1.4 },
          { id: 'b', ref: 'child', c: { x: .4, y: -.1 }, r: .4, rot: -.2 },
        ] },
        { key: 'child', depth: 1, extent: 1.8, paths: [{ d: 'M-.6,-.5L.6,-.5L0,.6Z', fade: null, fill: '#88cabc', opacity: .08 }, ...paths], children: [] },
      ] }
      const view: PaintView = { width: 620, height: 460, ox: 310 + variant * 3, oy: 230, ppu: 140 + variant * 11, dpr: variant % 2 + 1 }
      const layout = tileLayout(view), make = () => {
        const canvas = document.createElement('canvas'); canvas.width = Math.ceil(view.width * layout.ratio); canvas.height = Math.ceil(view.height * layout.ratio)
        return canvas
      }
      const expected = make(), actual = make(), before = expected.getContext('2d')!, after = actual.getContext('2d')!
      const oldStats = await new Promise<PaintStats>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<TileResponse>) => {
          if (data.kind === 'done') resolve(data.stats)
          else if (data.kind === 'error') reject(new Error(data.message))
          else if (data.kind === 'tile' && 'bitmap' in data) { before.drawImage(data.bitmap, Math.round(data.tile.x * layout.ratio), Math.round(data.tile.y * layout.ratio)); data.bitmap.close() }
        }
        worker.onerror = e => reject(new Error(e.message))
        worker.postMessage({ kind: 'render', id: variant + 1, sceneId: variant + 1, plan, view, ink: '#e8c47a', opacity: .55, stroke: 1, transport: 'bitmap' })
      })
      const stats = await current.paint({ plan, view, ink: '#e8c47a', opacity: .55, stroke: 1 }, (tile, bitmap) => after.drawImage(bitmap, Math.round(tile.x * layout.ratio), Math.round(tile.y * layout.ratio)))
      const a = before.getImageData(0, 0, expected.width, expected.height).data, b = after.getImageData(0, 0, actual.width, actual.height).data
      let changedBytes = 0
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changedBytes++
      const direct = make(), capture = make(), surface = current.attachSurface(direct)
      let directChangedBytes: number | undefined
      if (surface !== undefined) {
        await current.present({ plan, view, ink: '#e8c47a', opacity: .55, stroke: 1 }, surface, undefined, () => {})
        // The Worker acknowledges submitted drawing before the placeholder's
        // next rendering update. Compare the committed image, especially at DPR 2.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
        const ctx = capture.getContext('2d')!; ctx.drawImage(direct, 0, 0)
        const pixels = ctx.getImageData(0, 0, capture.width, capture.height).data
        directChangedBytes = 0
        for (let i = 0; i < a.length; i++) if (a[i] !== pixels[i]) directChangedBytes++
        current.releaseSurface(surface)
      }
      capture.width = capture.height = 0
      rows.push({ variant, changedBytes, directChangedBytes, paths: stats.paths, referenceMs: oldStats.ms, currentMs: stats.ms })
      expected.width = expected.height = actual.width = actual.height = 0
    }
  } finally { worker.terminate(); current.dispose(); URL.revokeObjectURL(url) }
  if (rows.some(row => row.changedBytes || row.directChangedBytes)) throw new Error(`Renderer pixel mismatch: ${JSON.stringify(rows)}`)
  return rows
}
