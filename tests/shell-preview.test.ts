import Decimal from 'break_eternity.js'
import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize, deserialize } from '../src/core/save/save'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { ShellPreviewEngine, packShell, unpackShell, shellFrame, shellPreviewKey, adoptShellCaches, type ShellDisplay } from '../src/ui/shell/shellPreview'
import { SnapshotPreviewClient } from '../src/ui/snapshotPreviewClient'
import { prepareOnlineCaches, releaseOnlineCaches } from '../src/ui/shell/shellPreviewClient'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
function setup() {
  const g = new Game(), id = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: id, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'flow', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
  g.state.run.manaTotal = new Decimal('1e20'); g.invalidate()
  return g
}
it('matches native settled rates, payouts and previews without mutating the live save', () => {
  const g = setup(), key = shellPreviewKey(g), before = serialize(g.state)
  const wire = new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot: before }).preview
  const d = unpackShell<ShellDisplay>(wire)
  expect(serialize(g.state)).toBe(before)
  for (const [id,n] of Object.entries(g.produce)) expect(d.rates[id].eq(n)).toBe(true)
  expect(d.reforge.gain.eq(g.reforgeGain())).toBe(true)
  expect(d.reforge.can).toBe(g.canReforge())
  expect(d.unity.p).toBe(g.bestCurveP())
  for (const layer of ['reforge', 'ascend', 'unity'] as const) {
    const p = g.prestigePreview(layer, { recovery: false })
    expect(d.forecasts[layer].targetCost.eq(p.targetCost)).toBe(true)
    expect(d.forecasts[layer].affordable).toEqual(p.affordable)
  }
})
it('updates warm balance and run frames while retaining drawings and refreshing payouts', () => {
  const g = setup(), key = shellPreviewKey(g), engine = new ShellPreviewEngine(Game)
  const first = unpackShell<ShellDisplay>(engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) }).preview)
  g.state.run.manaTotal = new Decimal('1e1000'); g.state.run.time = 10; g.state.life.playTime = 10
  const snapshot = serialize(g.state)
  const d = unpackShell<ShellDisplay>(engine.evaluate({ seq: 2, key, inventory: shellFrame(g) }).preview)
  expect(d.reforge.gain.gt(first.reforge.gain)).toBe(true)
  expect(d.reforge.gain.eq(g.reforgeGain())).toBe(true)
  expect(d.rates.mana.eq(first.rates.mana)).toBe(true)
  expect(serialize(g.state)).toBe(snapshot)
  expect(shellFrame(g)).not.toContain('source')
})
it('encodes Decimal extremes and nonfinite forecast numbers without loss', () => {
  const d = unpackShell<{ huge: Decimal; negative: Decimal; wait: number; zero: Decimal }>(packShell({ huge: new Decimal('1e1000'), negative: new Decimal('-1e500'), wait: Infinity, zero: new Decimal(0) }))
  expect(d.huge.eq('1e1000')).toBe(true); expect(d.negative.eq('-1e500')).toBe(true)
  expect(d.wait).toBe(Infinity); expect(d.zero.eq(0)).toBe(true)
})
it('invalidates on pin, target, investment and drawing changes but not on wallet growth', () => {
  const g = setup(), key = shellPreviewKey(g)
  g.state.res.insight = new Decimal('1e100'); expect(shellPreviewKey(g)).toBe(key)
  g.state.pin = 'r.precision'; expect(shellPreviewKey(g)).not.toBe(key)
  const engine = new ShellPreviewEngine(Game)
  expect(() => engine.evaluate({ seq: 1, key, snapshot: serialize(g.state) })).toThrow('context mismatch')
  const pinned = shellPreviewKey(g); g.state.automation.unityTarget = 'u.law.aether'; expect(shellPreviewKey(g)).not.toBe(pinned)
  const target = shellPreviewKey(g); g.state.upgrades['u.ink'] = 2; g.invalidate(); expect(shellPreviewKey(g)).not.toBe(target)
  const invested = shellPreviewKey(g); g.state.designs[g.state.designOrder[0]].rev++; g.invalidate(); expect(shellPreviewKey(g)).not.toBe(invested)
})
it('adopts only body-verified immutable production caches, preserving wallet and native flow authority', () => {
  const g = setup(), key = shellPreviewKey(g), snapshot = serialize(g.state)
  const d = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot }).preview)
  const rates = d.rates, id = g.state.designOrder[0]
  expect(g.peekFlow()).toBeUndefined()
  adoptShellCaches(g, d)
  expect(g.peekFlow()).toBeUndefined(); expect(serialize(g.state)).toBe(snapshot)
  expect(g.peekProductionShape(id)).toBeDefined()
  for (const [res,n] of Object.entries(g.produce)) expect(n.eq(rates[res])).toBe(true)
  const stale = unpackShell<ShellDisplay>(new ShellPreviewEngine(Game).evaluate({ seq: 1, key, snapshot }).preview)
  const other = new Game(deserialize(snapshot))
  other.state.designs[id].doc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, R: .4 }).doc
  other.invalidate(); adoptShellCaches(other, stale)
  expect(other.peekProductionShape(id)).toBeUndefined()
})
it('does not run a live solver when Worker is absent, and requires explicit retry', () => {
  vi.useFakeTimers(); vi.stubGlobal('Worker', undefined)
  const g = setup(), key = shellPreviewKey(g)
  Object.defineProperty(g, 'flow', { get() { throw new Error('live flow') } })
  const client = new SnapshotPreviewClient(g, { role: 'shell', key: shellPreviewKey, unpack: unpackShell<ShellDisplay>, inventory: shellFrame })
  const off = client.subscribe(vi.fn()); client.request(key); vi.advanceTimersByTime(40)
  expect(client.current(key)?.error).toBe(true)
  client.request(key, 2); vi.advanceTimersByTime(40); expect(client.current(key)?.error).toBe(true)
  off()
})
it('defers cold foreground work until body-checked caches arrive without settling any game time', () => {
  vi.useFakeTimers()
  let worker: { onmessage?: (e: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> }
  class FakeWorker {
    onmessage?: (e: { data: unknown }) => void
    postMessage = vi.fn(); terminate = vi.fn()
    constructor() { worker = this }
  }
  vi.stubGlobal('Worker', FakeWorker)
  const g = setup(), key = shellPreviewKey(g), before = serialize(g.state)
  Object.defineProperty(g, 'flow', { get() { throw new Error('must not compute live') } })
  expect(prepareOnlineCaches(g)).toBe(false)
  vi.advanceTimersByTime(40)
  const request = worker!.postMessage.mock.calls[0][0]
  const response = new ShellPreviewEngine(Game).evaluate(request)
  expect(response.key).toBe(key)
  worker!.onmessage?.({ data: response })
  expect(prepareOnlineCaches(g)).toBe(true)
  expect(serialize(g.state)).toBe(before)
  expect(worker!.terminate).toHaveBeenCalled()
  releaseOnlineCaches(g)
})
