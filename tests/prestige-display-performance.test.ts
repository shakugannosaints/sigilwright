import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import type { ShellDisplay } from '../src/ui/shell/shellPreview'
import { ShellPreviewEngine, shellPreviewKey, unpackShell } from '../src/ui/shell/shellPreview'
import { serialize } from '../src/core/save/save'

const curveStatus = vi.hoisted(() => ({ pending: false, error: false, retry: vi.fn() }))
const shellStatus = vi.hoisted(() => ({ display: undefined as ShellDisplay | undefined, pending: true, error: false, key: '', retry: vi.fn() }))
vi.mock('../src/ui/shell/ShellDisplay', () => ({ useShellDisplay: () => shellStatus }))
vi.mock('../src/ui/stars/useCurveScores', () => ({ useCurveScores: () => curveStatus }))
vi.mock('../src/ui/store', async importOriginal => {
  const original = await importOriginal<typeof import('../src/ui/store')>()
  return { ...original, useUI: Object.assign((select: (s: ReturnType<typeof original.useUI.getState>) => unknown) => select(original.useUI.getState()), original.useUI) }
})
let runtime: typeof import('../src/ui/runtime')
let topbar: typeof import('../src/ui/shell/TopBar')
let stars: typeof import('../src/ui/stars/Stars')
beforeAll(async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) })
  runtime = await import('../src/ui/runtime')
  topbar = await import('../src/ui/shell/TopBar')
  stars = await import('../src/ui/stars/Stars')
})
beforeEach(() => { runtime.replaceGame(new Game()); curveStatus.pending = false; shellStatus.display = undefined; shellStatus.pending = true })
afterEach(() => vi.restoreAllMocks())
afterAll(() => vi.unstubAllGlobals())

it('does not synchronously score curves or read payouts from the global bar while they are pending', () => {
  const g = runtime.game
  g.state.ward = 4; g.state.life.reforges = 1; g.state.run.manaTotal = new Decimal('1e100'); g.invalidate()
  curveStatus.pending = true
  const reads = [vi.spyOn(g, 'canReforge'), vi.spyOn(g, 'reforgeGain'), vi.spyOn(g, 'reforgeRate'), vi.spyOn(g, 'bestCurveP')]
  renderToStaticMarkup(createElement(topbar.TopBar))
  for (const read of reads) expect(read).not.toHaveBeenCalled()
})

it('uses one displayed payout for both the global reset label and its tooltip', () => {
  const g = runtime.game
  shellStatus.display = { reforge: { can: true, gain: new Decimal(123), peak: new Decimal(0), pastPeak: false } } as ShellDisplay
  shellStatus.pending = false
  const gain = vi.spyOn(g, 'reforgeGain')
  const html = renderToStaticMarkup(createElement(topbar.TopBar))
  expect(html).toContain('+123')
  expect(html).toContain('data-guide="reforge"')
  expect(gain).not.toHaveBeenCalled()
})

it('evaluates promotion requirements once per display and retains exact unmet gating', () => {
  const g = runtime.game
  g.state.ward = 2; g.invalidate(); curveStatus.pending = true
  const reqs = vi.spyOn(g, 'wardRequirements').mockReturnValue([{ key: 'ward.req.design', params: { p: 100 }, progress: .5, ok: false }])
  shellStatus.display = unpackShell(new ShellPreviewEngine(Game).evaluate({ seq: 1, key: shellPreviewKey(g), snapshot: serialize(g.state) }).preview)
  shellStatus.display!.requirements = [{ key: 'ward.req.design', params: { p: 100 }, progress: .5, ok: false }]
  shellStatus.pending = false
  const authority = vi.spyOn(g, 'canAdvanceWard')
  const html = renderToStaticMarkup(createElement(stars.Stars))
  expect(reqs).not.toHaveBeenCalled()
  expect(authority).not.toHaveBeenCalled()
  expect(html.match(/<button[^>]*class="btn primary wp-go"[^>]*>/)?.[0]).toContain('disabled')
})
