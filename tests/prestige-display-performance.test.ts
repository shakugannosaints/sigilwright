import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'

const curveStatus = vi.hoisted(() => ({ pending: false, error: false, retry: vi.fn() }))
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
beforeEach(() => { runtime.replaceGame(new Game()); curveStatus.pending = false })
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
  vi.spyOn(g, 'canReforge').mockReturnValue(true)
  vi.spyOn(g, 'reforgePeak').mockReturnValue(new Decimal(0))
  const gain = vi.spyOn(g, 'reforgeGain').mockReturnValue(new Decimal(123))
  const html = renderToStaticMarkup(createElement(topbar.TopBar))
  expect(html).toContain('+123')
  expect(html).toContain('data-guide="reforge"')
  expect(gain).toHaveBeenCalledTimes(1)
})

it('evaluates promotion requirements once per display and retains exact unmet gating', () => {
  const g = runtime.game
  g.state.ward = 2; g.invalidate(); curveStatus.pending = true
  const reqs = vi.spyOn(g, 'wardRequirements').mockReturnValue([{ key: 'ward.req.design', params: { p: 100 }, progress: .5, ok: false }])
  const authority = vi.spyOn(g, 'canAdvanceWard')
  const html = renderToStaticMarkup(createElement(stars.Stars))
  expect(reqs).toHaveBeenCalledTimes(1)
  expect(authority).not.toHaveBeenCalled()
  expect(html.match(/<button[^>]*class="btn primary wp-go"[^>]*>/)?.[0]).toContain('disabled')
})
