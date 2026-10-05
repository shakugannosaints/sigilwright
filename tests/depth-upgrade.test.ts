import Decimal from 'break_eternity.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { goalStatus } from '../src/core/economy/goals'
import { t } from '../src/i18n'

// Render the aether tab directly without requiring browser clicks in this regression.
vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  return { ...actual, useState: (initial: unknown) => actual.useState(initial === 'workshop' ? 'aether' : initial) }
})
afterAll(() => vi.unstubAllGlobals())

const depth = R.upgrades.must('a.depth')
const steps = R.research.must('r.course.3.3').levels!
const fixture = () => {
  const g = new Game()
  g.state.ward = 3
  g.state.researchLv['r.course.3.3'] = steps
  g.state.res.aether = new Decimal('1e20')
  g.invalidate()
  return g
}

describe('staged nesting-depth investment', () => {
  it('keeps the first purchased level visible and effective while the second remains locked', () => {
    const g = fixture(), before = g.stats.get('sub.depth')
    expect(depth.visible(g.state)).toBe(true)
    expect(g.buyUpgrade('a.depth')).toBe(true)
    expect(depth.visible(g.state)).toBe(true)
    expect(g.stats.get('sub.depth')).toBe(before + 1)
    expect(g.upgradeMaxed('a.depth')).toBe(false)
    expect(goalStatus(g, { kind: 'upgrade', id: 'a.depth', level: 2 }).ready).toBe(false)
    const funds = g.state.res.aether.toString()
    expect(g.buyUpgrade('a.depth')).toBe(false)
    expect(g.buyUpgradeN('a.depth', 100)).toBe(0)
    expect(g.buyCapped(['a.depth'])).toBe(0)
    expect(g.state.res.aether.toString()).toBe(funds)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(depth.visible(restored.state)).toBe(true)
    expect(restored.stats.get('sub.depth')).toBe(before + 1)
    restored.state.researchLv['r.course.3.7'] = steps
    restored.invalidate()
    expect(restored.buyUpgrade('a.depth')).toBe(true)
    expect(restored.upgradeMaxed('a.depth')).toBe(true)
    expect(depth.visible(restored.state)).toBe(true)
  })

  it('limits quantity, maximum and capped bulk purchases to the unlocked stage', () => {
    for (const mode of ['quantity', 'max', 'all'] as const) {
      const g = fixture()
      expect(g.upgradeBulk('a.depth', 100).k).toBe(1)
      expect(g.upgradeBulk('a.depth', 'max').k).toBe(1)
      expect(mode === 'all' ? g.buyCapped(['a.depth']) : g.buyUpgradeN('a.depth', mode === 'max' ? g.upgradeBulk('a.depth', 'max').k : 100)).toBe(1)
      expect(g.upgradeBulk('a.depth', 'max').k).toBe(0)
      expect(depth.visible(g.state)).toBe(true)
    }
  })

  it('preserves initial unlock conditions and legacy purchased progress', () => {
    const g = fixture()
    g.state.researchLv['r.course.3.3'] = steps - 1
    expect(depth.visible(g.state)).toBe(false)
    expect(g.buyUpgradeN('a.depth', 2)).toBe(0)
    g.state.flags['legacy.economy2'] = 1
    expect(depth.visible(g.state)).toBe(true)
    expect(g.buyUpgradeN('a.depth', 2)).toBe(2)
    delete g.state.flags['legacy.economy2']
    expect(depth.visible(g.state)).toBe(true)
    expect(g.upgradeMaxed('a.depth')).toBe(true)
  })

  it('renders the owned row with its next-stage requirement and a disabled purchase button', async () => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v) }, removeItem: (k: string) => { values.delete(k) } })
    const runtime = await import('../src/ui/runtime')
    const { Upgrades } = await import('../src/ui/blueprint/panels')
    const g = fixture()
    expect(g.buyUpgrade('a.depth')).toBe(true)
    runtime.replaceGame(g)
    const html = renderToStaticMarkup(createElement(Upgrades))
    const row = html.slice(html.indexOf('data-guide="upg-a.depth"'))
    expect(row).toContain('玄渊')
    expect(row).toContain('Lv 1')
    expect(row).toContain(t('up.a.depth.locked'))
    expect(row).toMatch(/class="up-cost" disabled=""/)
  })
})
