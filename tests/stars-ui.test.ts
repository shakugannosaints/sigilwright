import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'

let runtime: typeof import('../src/ui/runtime')
let ui: typeof import('../src/ui/store')
let stars: typeof import('../src/ui/stars/Stars')
beforeAll(async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) })
  runtime = await import('../src/ui/runtime')
  ui = await import('../src/ui/store')
  stars = await import('../src/ui/stars/Stars')
})
beforeEach(() => { runtime.replaceGame(new Game()); ui.useUI.getState().setView('stars') })
afterAll(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
const html = () => renderToStaticMarkup(createElement(stars.Stars))
const button = () => html().match(/<button[^>]*class="[^"]*st-lightall[^"]*"[^>]*>/)?.[0]

describe('persistent star bulk action', () => {
  it('shows the action when no stars are affordable, and enables it for the first prerequisite', () => {
    expect(button()).toContain('disabled')
    runtime.game.state.res.stardust = new Decimal('1e300')
    expect(runtime.game.starsReady('I')).toHaveLength(1)
    expect(button()).toBeDefined()
    expect(button()).not.toContain('disabled')
    expect(runtime.game.lightAll('I')).toBe(R.stars.all().filter(s => (s.sky ?? 'I') === 'I').length)
    expect(button()).toContain('disabled')
  })
  it('retains the selected sky after leaving and returning, and resets it on save replacement', () => {
    runtime.game.state.ward = 4
    runtime.game.invalidate()
    ui.useUI.setState({ starSky: 'II' })
    expect(ui.useUI.getState().starSky).toBe('II')
    ui.useUI.getState().setView('blueprint')
    ui.useUI.getState().setView('stars')
    expect(ui.useUI.getState().starSky).toBe('II')
    runtime.replaceGame(new Game())
    expect(ui.useUI.getState().starSky).toBeUndefined()
    expect(html()).toContain('sky-I')
  })
})
