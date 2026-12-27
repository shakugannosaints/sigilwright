import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { t } from '../src/i18n'
import { deserialize, serialize } from '../src/core/save/save'

// Static rendering uses Zustand's initial snapshot; read the seeded UI state for these UI checks.
vi.mock('../src/ui/store', async importOriginal => {
  const original = await importOriginal<typeof import('../src/ui/store')>()
  return { ...original, useUI: Object.assign((select: (s: ReturnType<typeof original.useUI.getState>) => unknown) => select(original.useUI.getState()), original.useUI) }
})

// Static rendering has no pointer events. Capture each star's actual tooltip for inspection.
const starTips = new Map<string, () => ReactNode>()
vi.mock('../src/ui/kit/Tip', async importOriginal => {
  const original = await importOriginal<typeof import('../src/ui/kit/Tip')>()
  return { ...original, Tip: (props: Parameters<typeof original.Tip>[0]) => {
    const guide = (props.children.props as { 'data-guide'?: string })['data-guide']
    if (guide?.startsWith('star-') && typeof props.content === 'function') starTips.set(guide, props.content)
    return createElement(original.Tip, props)
  } }
})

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
function tooltip(star: string) {
  starTips.clear()
  html()
  const content = starTips.get('star-' + star)
  if (!content) throw new Error(`Missing star tooltip: ${star}`)
  return renderToStaticMarkup(content())
}
const button = () => html().match(/<button[^>]*class="[^"]*st-lightall[^"]*"[^>]*>/)?.[0]

describe('persistent star bulk action', () => {
  it('only opens currency charts as their skies become available', () => {
    const g = runtime.game
    const charts = () => Array.from(html().matchAll(/data-star-chart="([^"]+)"/g), m => m[1])
    expect(charts()).toEqual(['stardust'])
    ui.useUI.setState({ starSky: 'paintSeal' })
    expect(html()).toContain('data-star-field="stardust"')
    g.state.life.ascensions = 1
    expect(charts()).toEqual(['stardust', 'crown'])
    g.state.life.unities = 1
    expect(charts()).toEqual(['stardust', 'crown', 'seal'])
    ui.useUI.setState({ starSky: 'paintSeal' })
    expect(html()).toContain('data-star-field="seal"')
  })
  it('shares the natural field of the main constellation with its coloring branch',()=>{
    runtime.game.state.res.crown = new Decimal(1)
    const markup=html()
    expect(markup).toContain('data-guide="star-s.dawn"')
    expect(markup).toContain('data-guide="star-s.paintDust.entry"')
    expect(markup).not.toContain('data-paint-chart')
    ui.useUI.setState({starSky:'paintCrown',starFocus:'s.paintCrown.fusion1'})
    expect(html()).toContain('data-star-field="crown"')
    expect(html()).toContain('data-guide="star-c.hand"')
    expect(html()).toContain('data-guide="star-s.paintCrown.fusion1"')
    runtime.replaceGame(new Game())
    expect(ui.useUI.getState().starFocus).toBeUndefined()
  })
  it('explains the late chart research prerequisite even when its full bill is affordable', () => {
    const g = runtime.game
    g.state.ward = 4
    g.state.stars = R.stars.all().filter(st => st.sky === 'IV' && st.id !== 's4.growth').map(st => st.id)
    g.state.res.stardust = new Decimal('1e200')
    ui.useUI.setState({ starSky: 'IV' })
    expect(g.starReady('s4.growth')).toBe(false)
    expect(button()).toContain('disabled')
    const prerequisite = t('stars.needResearch', { names: t(R.research.must('r.spiral').nameKey) })
    expect(tooltip('s4.growth')).toContain(prerequisite)
    g.state.research.push('r.spiral'); g.invalidate()
    expect(button()).not.toContain('disabled')
    expect(tooltip('s4.growth')).not.toContain(prerequisite)
    expect(g.lightAll('IV')).toBe(1)
  })
  it('explains the inner crown tier gate with enough currency, then enables purchases at tier III', () => {
    const g = runtime.game
    g.state.ward = 2
    g.state.life.ascensions = 1
    const outer = R.stars.all().filter(st => st.sky === 'crown' && (st.tier ?? 1) <= 2)
    g.state.res.crown = outer.reduce((sum, st) => sum.add(g.starCost(st.id)), new Decimal(0))
    expect(g.lightAll('crown')).toBe(outer.length)
    const inner = R.stars.all().filter(st => st.sky === 'crown' && (st.tier ?? 1) === 3)
    const bill = inner.reduce((sum, st) => sum.add(g.starCost(st.id)), new Decimal(0))
    g.state.res.crown = bill
    ui.useUI.setState({ starSky: 'crown' })
    expect(g.starCost('c2.keep').lte(g.state.res.crown)).toBe(true)
    expect(g.starReady('c2.keep')).toBe(false)
    expect(g.lightStar('c2.keep')).toBe(false)
    expect(g.lightAll('crown')).toBe(0)
    expect(g.state.res.crown.eq(bill)).toBe(true)
    expect(button()).toContain('disabled')
    expect(html()).toContain(t('stars.remainingTier', { tier: 3 }))
    expect(tooltip('c2.keep')).toContain(t('stars.needTier', { tier: 3 }))
    // Saving after bulk purchases does not introduce a persistent lock.
    const back = new Game(deserialize(serialize(g.state)))
    runtime.replaceGame(back)
    back.state.ward = 3
    back.invalidate()
    ui.useUI.setState({ starSky: 'crown' })
    expect(back.starReady('c2.keep')).toBe(true)
    expect(button()).not.toContain('disabled')
    expect(html()).not.toContain(t('stars.remainingTier', { tier: 3 }))
    expect(tooltip('c2.keep')).not.toContain(t('stars.needTier', { tier: 3 }))
    const firstPrice = back.starCost('c2.keep')
    expect(back.lightStar('c2.keep')).toBe(true)
    expect(back.state.res.crown.eq(bill.sub(firstPrice))).toBe(true)
    expect(back.lightAll('crown')).toBeGreaterThan(0)
  })

  it('allows a single purchase after a partial chapter III bulk purchase and replenishment', () => {
    const g = runtime.game
    g.state.ward = 3
    g.state.res.stardust = g.starCost('s3.aether')
    ui.useUI.setState({ starSky: 'III' })
    expect(g.lightAll('III')).toBe(1)
    expect(g.starsReady('III')).toEqual([])
    expect(button()).toContain('disabled')
    const shortage = t('stars.needCurrency', { name: t('res.stardust') })
    expect(tooltip('s3.k1')).toContain(shortage)
    g.state.res.stardust = g.starCost('s3.k1')
    expect(tooltip('s3.k1')).not.toContain(shortage)
    expect(button()).not.toContain('disabled')
    expect(g.lightStar('s3.k1')).toBe(true)
    expect(g.starReady('s3.cap')).toBe(true)
    g.state.res.stardust = new Decimal('1e100')
    const remaining = R.stars.all().filter(st => st.sky === 'III' && !g.state.stars.includes(st.id))
    expect(g.lightAll('III')).toBe(remaining.length)
    expect(g.lightAll('III')).toBe(0)
    expect(new Set(g.state.stars).size).toBe(g.state.stars.length)
    expect(button()).toContain('disabled')
  })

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
