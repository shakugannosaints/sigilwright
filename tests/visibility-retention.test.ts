import Decimal from 'break_eternity.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'

afterAll(() => vi.unstubAllGlobals())

describe('purchase visibility audit', () => {
  it.each(R.upgrades.all())('$id remains visible after purchasing', u => {
    const g = unlocked()
    if (['a.depth', 'rw.depth'].includes(u.id)) {
      expect(u.visible(g.state)).toBe(false); expect(g.buyUpgrade(u.id)).toBe(false); return
    }
    expect(u.visible(g.state)).toBe(true)
    expect(g.buyUpgrade(u.id)).toBe(true)
    expect(u.visible(g.state)).toBe(true)
  })
  it.each(R.research.all())('$id remains visible after researching', r => {
    const g = unlocked()
    if (r.retired || r.disabled) {
      expect(g.researchVisible(r.id)).toBe(false); expect(g.research(r.id)).toBe(false); return
    }
    g.state.research = g.state.research.filter(id => id !== r.id)
    delete g.state.researchLv[r.id]
    g.invalidate()
    expect(g.researchVisible(r.id)).toBe(true)
    expect(g.research(r.id)).toBe(true)
    expect(g.researchVisible(r.id)).toBe(true)
  })
  it.each(R.stars.all())('$id keeps its chart open after lighting', s => {
    const g = unlocked()
    g.state.stars = g.state.stars.filter(id => id !== s.id)
    g.invalidate()
    expect(g.lightStar(s.id)).toBe(true)
    expect(g.state.stars).toContain(s.id)
    expect(g.skyOpen(s.sky ?? 'I')).toBe(true)
  })

  it('retains a purchased slot upgrade after deleting the last design and reloading', () => {
    const g = new Game(), id = g.createDesign('唯一阵图', emptyDoc())
    const u = R.upgrades.must('u.slots')
    g.state.res.mana = new Decimal('1e10')
    expect(g.buyUpgrade(u.id)).toBe(true)
    const capacity = g.slotsMax()
    g.deleteDesign(id)
    expect(g.state.designOrder).toHaveLength(0)
    expect(u.visible(g.state)).toBe(true)
    expect(g.slotsMax()).toBe(capacity)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(u.visible(restored.state)).toBe(true)
    expect(restored.slotsMax()).toBe(capacity)
    expect(u.visible(new Game().state)).toBe(false)
  })

  it.each(['r.square', 'u.slots', 'a.depth'])('keeps the selected automation target %s visible when completed or locked', async id => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v) }, removeItem: (k: string) => { values.delete(k) } })
    const runtime = await import('../src/ui/runtime')
    const { Upgrades } = await import('../src/ui/blueprint/panels')
    const g = unlocked()
    g.state.automation.target = id
    if (id === 'u.slots') g.state.upgrades[id] = R.upgrades.must(id).max!
    if (id === 'a.depth') {
      g.state.upgrades[id] = 1
      delete g.state.researchLv['r.course.3.7']
    }
    g.invalidate()
    runtime.replaceGame(g)
    const html = renderToStaticMarkup(createElement(Upgrades))
    expect(html).toMatch(new RegExp(`<option value="${id.replaceAll('.', '\\.')}" disabled="" selected="">`))
    expect(html).toContain(id === 'r.square' ? '已研究' : id === 'u.slots' ? '已达最高等级' : '待解锁')
    expect(g.state.automation.target).toBe(id)
  })

  it('retains a completed reset investment target without presenting it as purchasable', async () => {
    const runtime = await import('../src/ui/runtime')
    const { Upgrades } = await import('../src/ui/blueprint/panels')
    const g = unlocked()
    g.state.automation.unityTarget = 'rw.fine'
    g.state.upgrades['rw.fine'] = 1
    g.invalidate()
    runtime.replaceGame(g)
    expect(renderToStaticMarkup(createElement(Upgrades))).toMatch(/<option value="rw.fine" disabled="" selected="">/)
    expect(g.prestigeTarget('unity')).toBe('')
  })

  it('does not let an unavailable selected upgrade suppress automatic resets', () => {
    const g = new Game()
    g.state.ward = 3
    g.state.upgrades['a.depth'] = 1
    g.state.researchLv['r.course.3.3'] = R.research.must('r.course.3.3').levels!
    g.state.automation.target = 'a.depth'
    g.invalidate()
    expect(g.automationProtected('ascend')).toBe(false)
    g.state.researchLv['r.course.3.7'] = R.research.must('r.course.3.7').levels!
    g.invalidate()
    expect(g.automationProtected('ascend')).toBe(false)
  })
})

const unlocked = () => {
  const g = new Game()
  g.state.ward = 6
  g.state.life.reforges = 10; g.state.life.ascensions = 10; g.state.life.unities = 10
  g.state.flags.altar = 1
  for (const r of R.research.all()) {
    g.state.research.push(r.id)
    g.state.researchLv[r.id] = r.levels ?? 1
    if (r.requiresFlag) g.state.flags[r.requiresFlag] = 1
  }
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.stars = R.stars.all().map(s => s.id)
  for(const star of R.stars.all())if(star.requiresFlag)g.state.flags[star.requiresFlag]=1
  for (const r of Object.keys(g.state.res)) g.state.res[r] = new Decimal('1e1000000')
  g.createDesign('显示条件检查', emptyDoc())
  g.invalidate()
  return g
}
