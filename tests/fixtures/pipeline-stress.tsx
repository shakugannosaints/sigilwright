import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { readDesignShare } from '../../src/core/save/designPackage'
import { game, replaceGame, initializeSaves } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import { App } from '../../src/ui/App'
import { importDesignInBackground } from '../../src/ui/studio/designImport'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { mainThreadPerformance, observePerformance } from '../../src/core/performance'
import { stressDrawing } from './pipeline-stress-cases'
import { comparePainter } from './pipeline-painter-parity'
import { EconomicPreviewClient, type EconomicPreviewDesired } from '../../src/ui/studio/economicPreviewClient'
import { economicVersion } from '../../src/ui/sigil/economicPreview'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import panCode from './player-pan.swdp.txt?raw'

type Row = { name: string; at: number; ms: number; phase: string; kind?: string; id?: number }
const economicClients = new Set<EconomicPreviewClient>(), economicRequest = EconomicPreviewClient.prototype.request
EconomicPreviewClient.prototype.request = function(desired) { economicClients.add(this); return economicRequest.call(this, desired) }
const economicStatus = () => [...economicClients].map(client => {
  const c = client as unknown as { game: Game; desired?: EconomicPreviewDesired; result?: { key: string; error?: boolean }; job?: { seq: number; desired: EconomicPreviewDesired }; seq: number }
  return { shapes: c.desired?.doc.shapes.length, compare: c.desired?.compare, seq: c.seq, job: c.job?.seq,
    jobCurrent: c.job?.desired.key === c.desired?.key, resultCurrent: c.result?.key === c.desired?.key,
    contextCurrent: c.desired && c.desired.context === economicVersion(c.game, c.desired.doc, c.desired.compare ? c.desired.id : undefined), error: c.result?.error }
})
const telemetry = { phase: 'boot', calls: [] as Row[], counts: {} as Record<string, number>,
  workers: [] as { name: string; posts: Row[]; replies: object[]; stopped?: number }[],
  longtasks: [] as object[], samples: [] as object[], errors: [] as string[], frames: [] as { at: number; ms: number; phase: string }[], ticks: 0,
  cameraInputs: [] as { at: number; type: string; phase: string }[], cameraCommits: [] as { at: number; matrix: string; phase: string }[],
  cameraWrites: [] as { at: number; phase: string }[] }
useStudio.subscribe((s, previous) => { if (s.planarView !== previous.planarView) telemetry.cameraWrites.push({ at: performance.now(), phase: telemetry.phase }) })
for (const type of ['wheel', 'pointerdown', 'pointermove', 'pointerup']) document.addEventListener(type, e => {
  if ((e.target as Element)?.closest?.('.studio-canvas')) telemetry.cameraInputs.push({ at: performance.now(), type, phase: telemetry.phase })
}, true)
new MutationObserver(records => {
  for (const record of records) if ((record.target as Element).matches('[data-studio-layer="geometry"] > g:first-child')) {
    telemetry.cameraCommits.push({ at: performance.now(), matrix: (record.target as Element).getAttribute('transform') ?? '', phase: telemetry.phase })
  }
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['transform'] })
for (const name of ['tick', 'analyzeDoc', 'analysisFor', 'productionShape', 'ley', 'geometryContextKey', 'economicContextKey', 'designsKey', 'curveQuality', 'rememberAnalysis'] as const) {
  const original = Game.prototype[name] as (...args: unknown[]) => unknown
  Object.defineProperty(Game.prototype, name, { configurable: true, writable: true, value: function(this: Game, ...args: unknown[]) {
    const at = performance.now()
    try { return original.apply(this, args) }
    finally {
      const ms = performance.now() - at
      telemetry.counts[name] = (telemetry.counts[name] ?? 0) + 1
      if (ms >= 8) telemetry.calls.push({ name, at, ms, phase: telemetry.phase })
    }
  } })
}
const NativeWorker = window.Worker
window.Worker = class extends NativeWorker {
  record: typeof telemetry.workers[number]
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options)
    this.record = { name: options?.name ?? String(url).split('/').at(-1)!, posts: [], replies: [] }
    telemetry.workers.push(this.record)
    this.addEventListener('message', ({ data }) => this.record.replies.push({ at: performance.now(), phase: telemetry.phase,
      type: data?.type, kind: data?.kind, stage: data?.stage, ms: data?.ms, stats: data?.stats, error: data?.message ?? data?.error }))
    this.addEventListener('error', e => telemetry.errors.push(`${this.record.name}: ${e.message}`))
  }
  postMessage(message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
    const at = performance.now()
    const renderer = new URLSearchParams(location.search).get('renderer')
    if (renderer && (message as { kind?: string }).kind === 'render') message = { ...message as object, backend: renderer }
    super.postMessage(message, options as Transferable[])
    this.record.posts.push({ name: this.record.name, at, ms: performance.now() - at, phase: telemetry.phase, kind: (message as { kind?: string })?.kind, id: (message as { id?: number })?.id })
  }
  terminate() { this.record.stopped = performance.now(); super.terminate() }
}
new PerformanceObserver(xs => { for (const x of xs.getEntries()) telemetry.longtasks.push({ at: x.startTime, ms: x.duration, phase: telemetry.phase }) }).observe({ entryTypes: ['longtask'] })
observePerformance(sample => telemetry.samples.push({ ...sample, phase: telemetry.phase }))
let previous = 0
function frame(at: number) { if (previous) telemetry.frames.push({ at, ms: at - previous, phase: telemetry.phase }); previous = at; requestAnimationFrame(frame) }
requestAnimationFrame(frame)
window.addEventListener('error', e => telemetry.errors.push(e.message))
window.addEventListener('unhandledrejection', e => telemetry.errors.push(String(e.reason)))

let active: string | undefined, baseDoc: SigilDoc | undefined
async function prepare(kind: string, count = 0) {
  telemetry.phase = `open:${kind}:${count}`
  useUI.getState().setModal(null)
  if (kind === 'library' || kind === 'blueprint') {
    useUI.getState().setSettings({ sigilPreviews: kind === 'library' })
    useUI.getState().setView('blueprint')
    return
  }
  if (kind === 'nested') active = Object.values(game.state.designs).find(d => d.name === '毕业·炎生成阵')?.id
  else if (kind === 'pan') {
    const share = readDesignShare(panCode), bundle = 'bundle' in share ? share.bundle : share
    active = (await importDesignInBackground(game, bundle, new AbortController().signal, () => {})).roots[0]
  } else {
    const doc = kind === 'ordinary' ? addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
      : stressDrawing(kind as Parameters<typeof stressDrawing>[0], count)
    active = game.createDesign(`压力-${kind}-${count}`, doc, undefined, true)
  }
  if (!active) throw new Error(`No drawing for ${kind}`)
  baseDoc = game.state.designs[active].doc
  useUI.getState().openStudio(active)
  // Studio loads unresolved works in an effect. Enable only after that load,
  // exactly as the player's solve switch would; do not race the load policy.
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  useStudio.getState().set({ solveEnabled: true, reveal: undefined })
}
function edit(step: number) {
  if (!baseDoc) return
  useStudio.getState().live({ ...baseDoc, shapes: baseDoc.shapes.map((s, i) => i ? s : { ...s, p: {
    ...s.p, ...(s.prim === 'segment' ? { x1: s.p.x1 + .0005 * step } : { cx: (s.p.cx ?? 0) + .0005 * step }),
  } }) }, false)
}
const status = () => ({ at: performance.now(), ready: useStudio.getState().solveReady,
  designs: game.state.designOrder.length, shapes: useStudio.getState().doc.shapes.length,
  ticks: telemetry.ticks, playTime: game.state.life.playTime,
  painting: [...document.querySelectorAll('[data-nested-renderer]')].map(n => Object.fromEntries([...n.attributes].filter(a => a.name.startsWith('data-')).map(a => [a.name, a.value]))),
  main: mainThreadPerformance(), telemetry })
Object.assign(window, { pipelineStress: { get game() { return game }, useUI, useStudio, prepare, edit, status,
  comparePainter,
  economicStatus,
  phase(name: string) { telemetry.phase = name },
  drawing: () => active ? game.peekAnalysis(active) : undefined } })

async function start() {
  await initializeSaves()
  const g = new Game(), id = g.createDesign('压力测试起点', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc)
  replaceGame(g)
  g.bus.on('tick', () => { telemetry.ticks++ })
  useUI.setState(s => ({ view: 'studio', studioDesign: id, settings: { ...s.settings, guide: false, music: 0, sfx: 0, reduceMotion: true, performanceWarnings: false } }))
  useStudio.getState().load(id); installDeviceWatch()
  createRoot(document.getElementById('root')!).render(<App />)
}
void start()
