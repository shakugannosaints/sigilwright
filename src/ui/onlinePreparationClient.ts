import type { Game, GeometryCacheEntry, ProductionCacheEntry } from '../core/economy/game'
import { serialize } from '../core/save/save'
import { designLibraryKey } from '../core/save/parts'
import { shellCacheSeed } from './shell/shellPreview'
import { applyOnlineTick, onlineTickKey, unpackOnlinePreparation, type OnlinePreparationReply } from './onlinePreparation'

export const ONLINE_PREPARATION_TIMEOUT = 60_000
/** One speculative job; edits wait for its response rather than restarting a busy Worker. */
export class OnlinePreparationClient {
  private worker?: Worker
  private workerDesigns?: string
  private workerGeometryContext?: string
  private seededGeometry = new WeakSet<GeometryCacheEntry['analysis']>()
  private job?: { id: number; owner: Game['state']; revision: number }
  private result?: { owner: Game['state']; revision: number; rows: ProductionCacheEntry[] }
  private timer?: ReturnType<typeof setTimeout>
  private seq = 0
  private listeners = new Set<() => void>()
  private failure?: string
  private completedTick?: { owner: Game['state']; revision: number; key: string; designs: string; draft: string; at: number; reply: OnlinePreparationReply }
  constructor(private g: Game) {}
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  error = () => this.failure
  private changed() { for (const fn of this.listeners) fn() }
  private fail(error: unknown) {
    clearTimeout(this.timer); this.timer = undefined; this.job = undefined
    this.worker?.terminate(); this.worker = undefined; this.failure = String(error); this.changed()
  }
  prepare(horizon = 1): boolean {
    if (typeof Worker === 'undefined' || !this.g.state.blueprint.nodes.some(n => n.type === 'sigil' && n.design)) return true
    if (this.failure) return false
    const { state: owner, revision } = this.g
    if (this.result?.owner === owner && this.result.revision === revision) return true
    if (this.job) return false
    this.start(horizon)
    return false
  }
  settle(dt: number, onlineSeconds: number, at: number, accepted?: (at: number) => void): number | undefined {
    if (typeof Worker === 'undefined') { accepted?.(at); this.tick(dt, onlineSeconds); return at }
    const completed = this.completedTick
    if (completed) {
      this.completedTick = undefined
      if (this.g.state === completed.owner && this.g.revision === completed.revision &&
          designLibraryKey(this.g.state.designs) === completed.designs && onlineTickKey(this.g.state) === completed.key) {
        try {
          const rows = unpackOnlinePreparation(completed.reply.wire!)
          // Any economic edit cancels the patch. A concurrent editor-only change
          // remains in place unless the tick itself tried to change that draft.
          const patch = JSON.parse(completed.reply.tick!)
          if ((patch.changed?.studioDraft !== undefined || patch.removed?.includes('studioDraft')) && JSON.stringify(this.g.state.studioDraft) !== completed.draft) return undefined
          applyOnlineTick(this.g, completed.reply.tick!, rows, () => accepted?.(completed.at))
          this.result = { owner: this.g.state, revision: this.g.revision, rows }
          return completed.at
        } catch (error) { this.fail(error); return undefined }
      }
    }
    if (!this.job && !this.failure) this.start(dt, { onlineSeconds, at })
    return undefined
  }
  private start(horizon: number, tick?: { onlineSeconds: number; at: number }) {
    const { state: owner, revision } = this.g, key = tick ? onlineTickKey(owner) : '', draft = tick ? JSON.stringify(owner.studioDraft) : ''
    const designs = designLibraryKey(owner.designs)
    const reuseDesigns = !!this.worker && designs === this.workerDesigns
    const context = this.g.geometryContextKey()
    if (!reuseDesigns || context !== this.workerGeometryContext) this.seededGeometry = new WeakSet()
    const id = ++this.seq
    this.job = { id, owner, revision }
    try {
      this.worker ??= new Worker(new URL('./compute.worker.ts', import.meta.url), { type: 'module', name: 'online' })
      const worker = this.worker
      // The worker retains exact geometry between replies. Send newly available
      // results once instead of transferring the same point graph every tick.
      const seed = shellCacheSeed(this.g, 'base', this.seededGeometry)
      worker.onmessage = ({ data }: MessageEvent<OnlinePreparationReply>) => {
        if (this.worker !== worker || this.job?.id !== data.id) return
        clearTimeout(this.timer); this.timer = undefined; this.job = undefined
        this.workerDesigns = !data.error && typeof data.wire === 'string' ? designs : undefined
        if (this.workerDesigns !== undefined) {
          this.workerGeometryContext = context
          for (const a of seed.seededGeometry) this.seededGeometry.add(a)
        }
        if (this.g.state !== owner || this.g.revision !== revision) { this.changed(); return }
        if (tick && (onlineTickKey(this.g.state) !== key || designLibraryKey(this.g.state.designs) !== designs)) { this.changed(); return }
        if (data.error || typeof data.wire !== 'string') { this.fail(data.error ?? 'Invalid online preparation'); return }
        if (tick) {
          if (typeof data.tick !== 'string') { this.fail('Invalid tick preparation'); return }
          this.completedTick = { owner, revision, key, designs, draft, at: tick.at, reply: data }; this.changed(); return
        }
        if (this.g.state === owner && this.g.revision === revision) {
          try { this.result = { owner, revision, rows: unpackOnlinePreparation(data.wire) } }
          catch (error) { this.fail(error); return }
        }
        this.changed()
      }
      worker.onerror = () => { if (this.worker === worker) this.fail('Online preparation failed') }
      worker.onmessageerror = () => { if (this.worker === worker) this.fail('Invalid online preparation message') }
      this.timer = setTimeout(() => this.fail('Online preparation timed out'), ONLINE_PREPARATION_TIMEOUT)
      worker.postMessage({ id, raw: serialize(reuseDesigns ? { ...owner, designs: {} } : owner), reuseDesigns, horizon: tick ? horizon : Math.min(5, Math.max(1, horizon)), seed: seed.fields.seed.wire,
        kind: tick ? 'tick' : undefined, onlineSeconds: tick?.onlineSeconds, knownProduction: tick ? seed.fields.knownCaches.production : undefined }, seed.transfers)
    } catch (error) { this.fail(error) }
  }
  tick(dt: number, onlineSeconds: number) {
    return this.g.withPreparedProductionCaches(this.result?.rows ?? [], () => this.g.tick(dt, onlineSeconds))
  }
  retry = () => { this.dispose(); this.failure = undefined; this.changed() }
  dispose() { this.seq++; clearTimeout(this.timer); this.timer = undefined; this.worker?.terminate(); this.worker = undefined; this.job = this.result = undefined; this.completedTick = undefined }
}
const clients = new WeakMap<Game, OnlinePreparationClient>()
export function onlinePreparationFor(g: Game): OnlinePreparationClient {
  let client = clients.get(g)
  if (!client) { client = new OnlinePreparationClient(g); clients.set(g, client) }
  return client
}
