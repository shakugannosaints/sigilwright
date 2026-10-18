import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useState } from 'react'
import { TiledNested } from '../../src/ui/sigil/TiledNested'
import { NestedTileClient } from '../../src/ui/sigil/tile-client'
import { tileLayout, type PaintPlan, type PaintView, type TileMessage } from '../../src/ui/sigil/tile-plan'

// Count only production frame buffers; independent comparison buffers are excluded.
const excluded = new WeakSet<HTMLCanvasElement>(), frames = new Set<HTMLCanvasElement>()
const counts = { allocations: 0, canvasCopies: 0, copiedPixels: 0, bitmapTiles: 0, surfaceTiles: 0, surfaces: 0, workers: 0, disposalAcks: 0, errors: 0 }
let completed: State | undefined
const NativeWorker = window.Worker
window.Worker = class extends NativeWorker {
  stopped = false
  surfacePlan?: PaintPlan
  surfaceJob?: { id: number; state: State }
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options); counts.workers++
    this.addEventListener('message', ({ data }) => {
      if (data?.kind === 'disposed') counts.disposalAcks++
      if (data?.kind === 'presented') counts.surfaceTiles++
      if (data?.kind === 'done' && this.surfaceJob?.id === data.id) completed = this.surfaceJob!.state
    })
  }
  postMessage(message: TileMessage, options?: Transferable[] | StructuredSerializeOptions) {
    if (message.kind === 'cancel') this.surfaceJob = undefined
    if (message.kind === 'render' && message.transport === 'surface') {
      if (message.plan) this.surfacePlan = message.plan
      if (this.surfacePlan) this.surfaceJob = { id: message.id, state: { plan: this.surfacePlan, view: message.view } }
    }
    Reflect.apply(NativeWorker.prototype.postMessage, this, options ? [message, options] : [message])
  }
  terminate() { if (!this.stopped) { counts.workers--; this.stopped = true }; super.terminate() }
}
const transfer = HTMLCanvasElement.prototype.transferControlToOffscreen
if (transfer) Object.defineProperty(HTMLCanvasElement.prototype, 'transferControlToOffscreen', { configurable: true, value: function(this: HTMLCanvasElement) {
  frames.add(this); counts.allocations++; counts.surfaces++
  return transfer.call(this)
} })
const getContext = HTMLCanvasElement.prototype.getContext, drawImage = CanvasRenderingContext2D.prototype.drawImage
Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: function (this: HTMLCanvasElement, ...args: unknown[]) {
  if (args[0] === '2d' && !excluded.has(this) && !frames.has(this)) { frames.add(this); counts.allocations++ }
  return Reflect.apply(getContext, this, args)
} })
Object.defineProperty(CanvasRenderingContext2D.prototype, 'drawImage', { configurable: true, value: function (this: CanvasRenderingContext2D, ...args: unknown[]) {
  if (this.canvas instanceof HTMLCanvasElement && !excluded.has(this.canvas)) {
    if (args[0] instanceof HTMLCanvasElement) { counts.canvasCopies++; counts.copiedPixels += args[0].width * args[0].height }
    if (args[0] instanceof ImageBitmap) counts.bitmapTiles++
  }
  return Reflect.apply(drawImage, this, args)
} })
const onError = () => { counts.errors++ }
window.addEventListener('error', onError)

function plan(n: number, count = 64): PaintPlan {
  return { roots: [{ id: 'root', ref: 'scene', c: { x: 0, y: 0 }, r: 1, rot: 0 }], definitions: [{ key: 'scene', depth: 0, extent: 1.8, children: [], paths: [
    { d: 'M-.65,-.65L.65,-.65L0,.65Z', fade: null, fill: '#88cabc', opacity: n % 2 ? .02 : .07 },
    ...Array.from({ length: count }, (_, i) => ({ d: `M-1.4,${-.9 + i % 64 / 35}L1.4,${.9 - i % 64 / 35}`,
      fade: { from: 1.1, to: 1.65 }, ink: i % 3 ? '#e8c47a' : '#88cabc', opacity: n % 2 && i % 5 ? .28 : .9,
      width: n % 2 && i % 5 === 0 ? 1.6 : 1.25, ...(i % 3 === 0 ? { dash: [3, 5] } : {}) })),
  ] }], junctions: { xy: new Float64Array([0, 0, .125, .25, -.125, -.25]), strong: new Uint8Array([0, 1, 0]) } }
}
interface State { plan: PaintPlan; view: PaintView }
const initial: State = { plan: plan(0), view: { width: 640, height: 480, ox: 320, oy: 240, ppu: 200, dpr: 1 } }
let update: (next: State) => void
function Fixture() {
  const [state, setState] = useState(initial)
  update = setState
  const v = state.view
  return <><button onClick={() => void run().catch(e => { Object.assign(window, { repaintFailure: String(e) }); document.querySelector('#result')!.textContent = String(e) })}>验证重绘</button><output id="result">ready</output>
    <svg width={v.width} height={v.height}><g transform={`translate(${v.ox} ${v.oy}) scale(${v.ppu} ${-v.ppu})`}>
      <TiledNested plan={state.plan} view={v} ink="#e8c47a" onError={onError} timeoutMs={15000} />
    </g></svg></>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
async function until(check: () => boolean) {
  const end = performance.now() + 20000
  while (!check()) { if (performance.now() > end) throw new Error('Frame did not settle'); await nextFrame() }
}
async function settled(next?: State) {
  // Commit the replacement before testing readiness: otherwise React can still
  // expose the previous ready frame while its prop update is queued.
  if (next) flushSync(() => update(next))
  const target = next ?? initial
  await until(() => completed?.plan === target.plan && completed?.view === target.view && !!document.querySelector('[data-nested-renderer][data-state="ready"]'))
  // Worker completion precedes the transferred canvas's rendering update.
  await nextFrame(); await nextFrame()
  if (counts.errors) throw new Error('Painter reported an error')
}
async function compare(state: State) {
  const canvas = document.querySelector('foreignObject canvas') as HTMLCanvasElement
  const layout = tileLayout(state.view), reference = document.createElement('canvas')
  excluded.add(reference); reference.width = canvas.width; reference.height = canvas.height
  const ctx = reference.getContext('2d')!, client = new NestedTileClient()
  try {
    await client.paint({ ...state, ink: '#e8c47a', opacity: .55, stroke: 1 }, (tile, bitmap) => ctx.drawImage(bitmap, Math.round(tile.x * layout.ratio), Math.round(tile.y * layout.ratio)))
    const capture = document.createElement('canvas'); excluded.add(capture)
    capture.width = reference.width; capture.height = reference.height
    const captureCtx = capture.getContext('2d')!
    captureCtx.drawImage(canvas, 0, 0)
    const actual = captureCtx.getImageData(0, 0, capture.width, capture.height).data
    const expected = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let changedBytes = 0
    for (let i = 0; i < actual.length; i++) if (actual[i] !== expected[i]) changedBytes++
    if (changedBytes) {
      const expectedCopy = document.createElement('canvas'); excluded.add(expectedCopy)
      expectedCopy.width = reference.width; expectedCopy.height = reference.height
      expectedCopy.getContext('2d')!.drawImage(reference, 0, 0)
      const evidence = document.createElement('section')
      evidence.append('actual / expected', capture, expectedCopy); document.body.append(evidence)
      const first = actual.findIndex((v, i) => v !== expected[i])
      throw new Error(`Pixel mismatch: ${changedBytes} bytes; first pixel ${Math.floor(first / 4)}: ${[...actual.slice(first - first % 4, first - first % 4 + 4)]} / ${[...expected.slice(first - first % 4, first - first % 4 + 4)]}; frame ${canvas.width}x${canvas.height}; counts ${JSON.stringify(counts)}`)
    }
    return { changedBytes, pixels: canvas.width * canvas.height }
  } finally { client.dispose(); reference.width = reference.height = 0 }
}
async function run() {
  await settled()
  const rows: object[] = [], first = document.querySelector('foreignObject canvas')
  rows.push({ stage: 'initial', ...counts, ...await compare(initial) })
  let state = initial
  for (let n = 1; n <= 6; n++) {
    state = { ...state, plan: plan(n) }; await settled(state)
    rows.push({ stage: `hover-${n}`, ...counts, sameCanvas: document.querySelector('foreignObject canvas') === first, ...await compare(state) })
  }
  const tilesBefore = counts.bitmapTiles + counts.surfaceTiles
  flushSync(() => update({ ...state, plan: plan(7, 4096) }))
  await until(() => counts.bitmapTiles + counts.surfaceTiles > tilesBefore)
  const cancelledPartialFrame = !!document.querySelector('[data-state="refining"]')
  if (!cancelledPartialFrame) throw new Error('The partial-frame cancellation was not exercised')
  state = { ...state, plan: plan(8) }; await settled(state)
  rows.push({ stage: 'replace-partial-frame', cancelledPartialFrame, ...counts, ...await compare(state) })
  state = { ...state, view: { ...state.view, ox: 347, oy: 225, ppu: 260 } }; await settled(state)
  rows.push({ stage: 'pan-and-zoom', ...counts, ...await compare(state) })
  state = { ...state, view: { ...state.view, width: 520, height: 360, dpr: 1.25 } }; await settled(state)
  rows.push({ stage: 'resize-and-dpr', ...counts, ...await compare(state) })
  const result = { rows, beforeUnmount: { ...counts }, buffers: [...frames].map(c => ({ width: c.width, height: c.height })), userAgent: navigator.userAgent }
  root.unmount()
  await until(() => counts.workers === 0)
  const released = [...frames].every(c => (!c.width && !c.height) || c.dataset.released === 'true' && !c.isConnected)
  if (!released) throw new Error('Frame buffers leaked after unmount')
  if (counts.surfaces && counts.disposalAcks !== 1) throw new Error('Surface disposal was not acknowledged')
  const final = { ...result, allBuffersReleased: released, disposalAcknowledged: counts.disposalAcks, allWorkersStopped: counts.workers === 0 }
  Object.assign(window, { repaintResult: final })
  const output = document.createElement('pre'); output.textContent = JSON.stringify(final, null, 2); document.body.append(output)
  return final
}
Object.assign(window, { runTiledRepaint: run })
