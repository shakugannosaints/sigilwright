import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { serialize, importDesign, importSave, unpack } from '../../src/core/save/save'
import { SAVE_DATABASE, openSaveDatabase, writeSavePatch } from '../../src/core/save/indexed'
import { SAVE_SLOT_IDS, saveSlotKey } from '../../src/core/save/slots'
import { journalKey, BACKEND_KEY, SavePartsBuilder } from '../../src/core/save/parts'
import code from './complex-player-code.txt?raw'
import historicalURL from '../../docs/reviews/2026-10-05/subarray-extreme-v4/data/ordinary-final/ending-before-extra-design-search.txt.gz?url'

// Dedicated local origin only. This fixture deliberately resets its own test saves.
const scenario = new URLSearchParams(location.search).get('case') ?? 'small'
if (location.hostname !== '127.0.0.1' || !(location.port === '3214' || location.port === '3216' && scenario === 'player')) throw new Error('Use a dedicated localhost audit origin')
const resume=new URLSearchParams(location.search).has('resume')
if(!resume) {
await new Promise<void>((resolve, reject) => {
  const request = indexedDB.deleteDatabase(SAVE_DATABASE)
  request.onsuccess = () => resolve(); request.onerror = () => reject(request.error)
  request.onblocked = () => reject(new Error('Close the previous audit tab before seeding another case'))
})
for (const id of SAVE_SLOT_IDS) { localStorage.removeItem(saveSlotKey(id)); localStorage.removeItem(journalKey(id)) }
localStorage.removeItem(BACKEND_KEY)
localStorage.setItem('sigilwright.save.active.v1', '1')
localStorage.setItem('sigilwright.settings.v1', JSON.stringify({ music: 0, sfx: 0, reduceMotion: true, perf: 'saver', guide: false, geometrySound: false }))
}
const seed = new Game(), complex = scenario.startsWith('dense')
const doc = complex ? importDesign(code.trim()).doc
  : { shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .65, rot: 0 } }], nextSeq: 2 }
if (complex) {
  seed.state.ward = 6; seed.state.research = R.research.all().map(r => r.id)
  for (const r of R.rules.all()) seed.state.rules[r.id] = 'mastered'
  seed.state.life.precisionBest = .02
}
seed.state.designs.d2 = { id: 'd2', name: complex ? 'Dense audit design' : 'Audit triangle', doc, rev: 1, created: 1, updated: 1, history: [] }
seed.state.designOrder = ['d2']; seed.state.nextId = 3; seed.state.flags.started = 1
seed.state.blueprint.nodes.push({ id: 'n2', type: 'sigil', design: 'd2', x: 120, y: 220, cfg: { combined: 1 } })
seed.state.blueprint.links.push({ id: 'l1', from: 'n2', fromPort: 'out', to: 'n1', toPort: 'in' })
seed.state.lastSeen = Date.now() - (scenario === 'dense-offline' || scenario === 'small-offline' ? 8 * 3600_000 : 0)
let raw = serialize(seed.state)
if(scenario==='malformed') {
  const state=JSON.parse(raw)
  state.designs.d2.doc.shapes=[{id:'s1',seq:1,prim:'cycloid',p:{cx:0,cy:0,R:.5,rot:0,n:1e9}}]
  raw=JSON.stringify(state)
}
if (scenario === 'historical') {
  const response = await fetch(historicalURL)
  const bytes = new Uint8Array(await response.arrayBuffer())
  // Preview servers may send Content-Encoding:gzip, which the browser has already decoded.
  const historicalCode = bytes[0] === 0x1f && bytes[1] === 0x8b
    ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    : new TextDecoder().decode(bytes)
  const state = JSON.parse(unpack('SW1.', historicalCode.trim()))
  state.lastSeen = Date.now() - 8 * 3600_000
  raw = JSON.stringify(state)
}
if (scenario === 'player') {
  // A browser audit intercepts this route with an explicitly supplied file.
  // Player data stays outside the repository and the normal browser profile.
  const response = await fetch('/__offline-player-save.txt')
  if (!response.ok) throw new Error('Missing isolated player-save audit route')
  const code = (await response.text()).trim()
  const state = new Game(importSave(code)).state
  const offlineSeconds = new URLSearchParams(location.search).get('offlineSeconds')
  if (offlineSeconds !== null) {
    const seconds = Number(offlineSeconds)
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Invalid player audit interval')
    state.lastSeen = Date.now() - seconds * 1000
  }
  raw = serialize(state)
  if (!resume) {
    const db = await openSaveDatabase()
    await writeSavePatch(db, { ...new SavePartsBuilder().capture(state), slot: 1, seq: 1 })
    db.close()
    localStorage.setItem(BACKEND_KEY, 'indexed-v1')
  }
}
if(!resume && scenario !== 'player')localStorage.setItem(saveSlotKey(1), raw)

const started = performance.now()
const metrics = { scenario, rawBytes: new TextEncoder().encode(raw).length, heartbeats: 0, maxHeartbeatGapMs: 0,
  clicks: [] as number[], longtasks: [] as { start: number; ms: number }[],
  calls: [] as { method: string; at: number; ms: number; id?: unknown; stack?: string }[],
  workers: [] as { url: string; sent: number[]; received: number[]; terminated?: number }[], errors: [] as string[] }
const at = () => +(performance.now() - started).toFixed(2)
const probe = document.createElement('aside')
probe.style.cssText = 'position:fixed;bottom:10px;left:10px;z-index:10000;padding:9px;background:#090f1c;color:#d9bb79;font:12px monospace;max-width:460px;max-height:45vh;overflow:auto'
probe.innerHTML = '<div>独立测试存档 · 不点击继续游戏</div><button class="btn sm" data-testid="response-test">测试页面响应</button><pre data-testid="startup-probe" style="white-space:pre-wrap;margin:7px 0 0"></pre>'
document.body.append(probe)
probe.querySelector('button')!.addEventListener('click', () => metrics.clicks.push(at()))
new PerformanceObserver(list => {
  for (const entry of list.getEntries()) metrics.longtasks.push({ start: +(entry.startTime - started).toFixed(2), ms: +entry.duration.toFixed(2) })
}).observe({ type: 'longtask' })
window.addEventListener('error', e => metrics.errors.push(e.message))
window.addEventListener('unhandledrejection', e => metrics.errors.push(String(e.reason)))
for (const method of ['simulate', 'tick', 'productionShape', 'geometryAnalysis', 'analysisFor', 'checkUnlocks'] as const) {
  const target = Game.prototype as unknown as Record<string, (...args: unknown[]) => unknown>
  const original = target[method]
  target[method] = function (...args: unknown[]) {
    const begin = performance.now(), start = at()
    const stack = method === 'simulate' || method === 'tick' ? new Error().stack : undefined
    try { return original.apply(this, args) }
    finally {
      const ms = performance.now() - begin
      if ((ms > 25 || method === 'simulate') && metrics.calls.length < 160) metrics.calls.push({ method, at: start, ms: +ms.toFixed(2),
        id: method === 'geometryAnalysis' ? args[1] : method === 'analysisFor' || method === 'productionShape' ? args[0] : undefined,
        stack: stack ?? (ms > 500 ? new Error().stack : undefined) })
    }
  }
}
const NativeWorker = window.Worker
window.Worker = class extends NativeWorker {
  trace: typeof metrics.workers[number]
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options)
    this.trace = { url: String(url), sent: [], received: [] }; metrics.workers.push(this.trace)
    this.addEventListener('message', () => this.trace.received.push(at()))
  }
  override postMessage(message: unknown, transferOrOptions?: Transferable[] | StructuredSerializeOptions) {
    this.trace.sent.push(at()); super.postMessage(message, transferOrOptions as Transferable[])
  }
  override terminate() { this.trace.terminated = at(); super.terminate() }
}
const runtime = await import('../../src/ui/runtime')
// Keep the visible probe from intercepting actual game buttons during handoff checks.
probe.style.pointerEvents='none'
probe.querySelector('button')!.style.pointerEvents='auto'
let last = performance.now()
window.setInterval(() => {
  const now = performance.now()
  metrics.heartbeats++; metrics.maxHeartbeatGapMs = Math.max(metrics.maxHeartbeatGapMs, +(now - last).toFixed(2)); last = now
  probe.querySelector('pre')!.textContent = JSON.stringify({ ...metrics, elapsedMs: at(), status: runtime.saveStatus().phase,
    pendingOffline:runtime.game.state.offlineProgress, progress:runtime.getEntryProgress(), playable: runtime.canPlaySave(), designs: runtime.game.state.designOrder.length, mana: runtime.game.state.res.mana.toString(),
    rawRetained: localStorage.getItem(saveSlotKey(1)) === raw, view: document.querySelector('.app-root')?.className }, null, 2)
}, 100)
await import('../../src/main')
