import '../../src/content'
import { PngEncoder } from '../../src/ui/sigil/pngEncoder'
import { rasterSvg, thumbBitmap } from '../../src/ui/sigil/bitmap'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'

async function pixels(blob: Blob | string) {
  const url = typeof blob === 'string' ? blob : URL.createObjectURL(blob)
  const image = new Image()
  try {
    image.src = url; await image.decode()
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height
    const ctx = canvas.getContext('2d')!; ctx.drawImage(image, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    canvas.width = canvas.height = 0; return data
  } finally { if (typeof blob !== 'string') URL.revokeObjectURL(url); image.src = '' }
}
function compare(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  if (a.length !== b.length) throw new Error('PNG dimensions changed')
  let changed = 0, maxError = 0
  for (let i = 0; i < a.length; i++) { const error = Math.abs(a[i] - b[i]); if (error) changed++; maxError = Math.max(maxError, error) }
  return { channels: a.length, changed, maxError }
}
const native = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Native PNG failed'))))
async function run() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!, encoder = new PngEncoder()
  for (let alpha = 0; alpha < 256; alpha++) {
    ctx.fillStyle = `rgba(${(alpha * 17) % 256},${(alpha * 73) % 256},${255 - alpha},${alpha / 255})`
    ctx.fillRect(alpha, 0, 1, 256)
  }
  const gradient = ctx.createLinearGradient(0, 0, 256, 256)
  gradient.addColorStop(0, '#e8c47a00'); gradient.addColorStop(1, '#469de580')
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 256, 256)
  ctx.globalAlpha = .3; ctx.strokeStyle = '#f4965b'; ctx.lineWidth = 1.3
  for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(128, 128, 12 + i * 15, 0, 2 * Math.PI); ctx.stroke() }
  const start = performance.now(), encoded = await encoder.encode(canvas)
  const rows = [{ scenario: 'alpha-gradient-overlap', ms: performance.now() - start, ...compare(await pixels(await native(canvas)), await pixels(encoded)) }]
  canvas.width = canvas.height = 0
  const colors = new Map([['--gold', '#e8c47a'], ['--fire', '#ef7855']])
  const markup = '<svg viewBox="-1 -1 2 2"><path d="M-.8 -.7L.8 .7M-.8 .7L.8 -.7" stroke="#e8c47a" stroke-width="1.2" vector-effect="non-scaling-stroke" opacity=".23"/><circle r=".6" fill="#f4965b" opacity=".15"/></svg>'
  const WorkerClass = window.Worker
  const render = async (worker: boolean, nested: boolean) => {
    if (!worker) Object.assign(window, { Worker: undefined })
    try {
      if (!nested) return (await rasterSvg(markup, 256, colors)).href
      const leaf = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .65, rot: .1 }).doc
      const middle = addShape(addShape(emptyDoc(), 'sub', { did: 1, cx: -.2, cy: 0, r: .5, rot: .3 }).doc, 'sub', { did: 1, cx: .2, cy: 0, r: .5, rot: -.3 }).doc
      const doc = addShape(addShape(emptyDoc(), 'sub', { did: 2, cx: 0, cy: 0, r: .8, rot: .2 }).doc, 'ray', { x: 0, y: 0, a: .4 }).doc
      return (await thumbBitmap({ doc, size: 128 }, id => id === 'd1' ? leaf : id === 'd2' ? middle : undefined, colors, undefined, worker ? 'worker' : 'native')).href
    } finally { Object.assign(window, { Worker: WorkerClass }) }
  }
  for (const nested of [false, true]) {
    const original = await render(false, nested), background = await render(true, nested)
    rows.push({ scenario: nested ? 'nested-ray-thumbnail' : 'non-scaling-svg', ms: 0, ...compare(await pixels(original), await pixels(background)) })
  }
  return rows
}
Object.assign(window, { pngEncodingHarness: { run } })
