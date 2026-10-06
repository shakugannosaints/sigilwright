import '../../src/content'
import { nestedPattern } from './nested-pattern'
import { buildNestedDrawing } from '../../src/ui/sigil/nested'
import { packNestedPaint } from '../../src/ui/sigil/render'
import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import type { PaintStats } from '../../src/ui/sigil/tile-plan'

async function run() {
  const { g, id } = nestedPattern(2, true), doc = g.state.designs[id].doc
  const plan = packNestedPaint(buildNestedDrawing(doc.shapes, key => g.state.designs[key]?.doc, [id]))
  const request = { plan, view: { width: 880, height: 620, ox: 440, oy: 310, ppu: 240, dpr: 1 }, ink: '#e8c47a', opacity: .55, stroke: 1 }
  const client = new NestedTileClient(), rows: { mode: string; totalMs: number; firstVisibleMs: number; stats: PaintStats }[] = []
  let png: Uint8ClampedArray | undefined, bitmap: Uint8ClampedArray | undefined
  try {
    for (let pass = 0; pass < 8; pass++) for (const mode of pass % 2 ? ['bitmap', 'png'] : ['png', 'bitmap']) {
      const canvas = document.createElement('canvas'); canvas.width = 880; canvas.height = 620
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      let firstVisibleMs = 0
      const start = performance.now()
      let stats: PaintStats
      if (mode === 'bitmap') stats = await client.paint(request, (tile, image) => {
        ctx.drawImage(image, tile.x, tile.y, tile.width, tile.height)
        if (!firstVisibleMs) firstVisibleMs = performance.now() - start
      })
      else {
        const result = await client.render(request); stats = result.stats
        for (const { tile, blob } of result.tiles) {
          const image = await createImageBitmap(blob)
          try { ctx.drawImage(image, tile.x, tile.y, tile.width, tile.height) } finally { image.close() }
        }
        firstVisibleMs = performance.now() - start
      }
      const totalMs = performance.now() - start
      if (pass) rows.push({ mode, totalMs, firstVisibleMs, stats })
      if (pass === 7) {
        const pixels = ctx.getImageData(0, 0, 880, 620).data; if (mode === 'png') png = pixels; else bitmap = pixels
        const image = new Image(); image.src = canvas.toDataURL(); image.width = 440; image.title = mode; document.body.append(image)
      }
      canvas.width = canvas.height = 0
    }
  } finally { client.dispose() }
  let changed = 0, maxAlpha = 0, maxOnDark = 0
  for (let i = 0; i < png!.length; i += 4) {
    maxAlpha = Math.max(maxAlpha, Math.abs(png![i + 3] - bitmap![i + 3]))
    for (let c = 0; c < 4; c++) if (png![i+c] !== bitmap![i+c]) changed++
    for (let c = 0; c < 3; c++) {
      const dark = [11, 14, 26][c], a = png![i+c] * png![i+3] / 255 + dark * (1-png![i+3]/255)
      const b = bitmap![i+c] * bitmap![i+3] / 255 + dark * (1-bitmap![i+3]/255)
      maxOnDark = Math.max(maxOnDark, Math.abs(a-b))
    }
  }
  return { rows, pixels: { changed, maxAlpha, maxOnDark }, userAgent: navigator.userAgent }
}
Object.assign(window, { runTileTransport: run })
document.querySelector('#result')!.textContent = 'ready'
