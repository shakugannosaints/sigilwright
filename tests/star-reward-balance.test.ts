import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { StatSheet } from '../src/core/stats/stats'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { layeredHexagram, layeredPentad } from '../tools/simulator/extreme-designs'
import { generatorRates } from '../src/content/economy/nodes'
import zh from '../src/i18n/zh-CN.json'

const numbered = ['s.k1', 's.k2', 's2.k1', 's2.k2', 's3.k1', 's3.k2', 's4.k1', 's5.k']
const mods = (ids: string[]) => ids.flatMap(id => R.stars.must(id).mods ?? [])
const defs = new Map(R.stats.all().map(s => [s.id, s]))

describe('star reward distribution', () => {
  it('removes the numbered resonance inversion while preserving the total production budget', () => {
    const values = numbered.map(id => R.stars.must(id).mods!.find(m => m.stat === 'k')!.value as number)
    values.forEach((v, i) => { if (i) expect(v).toBeGreaterThanOrEqual(values[i - 1]) })
    const current = new StatSheet(defs, mods(numbered))
    const previous = new StatSheet(defs, [{ stat: 'k', op: 'add', value: .43, source: 'previous-total' }])
    const rates = (stats: StatSheet) => generatorRates({ stats, k: stats.get('k'), unit: new Decimal(1), inv: 1,
      analysis: { ...analyze(layeredHexagram(1), defaultContext()), kind: 'generator', output: { ...analyze(emptyDoc(), defaultContext()).output, fire: 1000 }, geometricFour: 1000 } })
    expect(rates(current).fire).toBeCloseTo(Number(rates(previous).fire), 10)
  })
  it.each([
    ['stardust.mul', 's4.dust', 's5.dust', 25],
    ['crown.mul', 's4.crown', 's5.crown', 4],
    ['seal.mul', 's4.gate', 's5.gate', 4],
  ])('keeps the IV/V combined %s budget with a stronger V reward', (stat, a, b, budget) => {
    const fourth = new StatSheet(defs, mods([a])).get(stat)
    const fifth = new StatSheet(defs, mods([b])).get(stat)
    expect(fifth).toBeGreaterThan(fourth)
    expect(new StatSheet(defs, mods([a, b])).get(stat)).toBeCloseTo(Number(budget), 12)
  })
  it('improves precision at the second star without changing combined precision', () => {
    expect(new StatSheet(defs, mods(['s2.fine'])).get('precision'))
      .toBeLessThan(new StatSheet(defs, mods(['s.fine'])).get('precision'))
    expect(new StatSheet(defs, mods(['s.fine', 's2.fine'])).get('precision')).toBeCloseTo(.072, 12)
    expect(zh['star.fine']).not.toBe(zh['star2.fine'])
    expect(zh['star.s3.dust']).toBe('星河')
    expect(zh['star.s4.dust']).toBe('星海')
  })
  it('keeps the first chapter gate reachable with the new first-star precision', () => {
    const g = new Game()
    g.state.stars = R.stars.all().filter(s => (s.sky ?? 'I') === 'I').map(s => s.id)
    g.state.research = R.research.all().filter(r => (r.tier ?? 1) === 1 && r.branch !== 'deepen').map(r => r.id)
    g.state.researchLv['r.precision'] = 3
    g.state.upgrades['u.capacity'] = 24
    g.state.run.manaTotal = new Decimal(1e8); g.invalidate()
    g.createDesign('first chapter geometry', layeredHexagram(3))
    expect(g.canAdvanceWard()).toBe(true)
  })
  it('uses the new nested gate in both progress display and advancement', () => {
    const g = new Game()
    g.state.ward = 3; g.state.life.crownTotal = new Decimal(500)
    g.state.research.push('r.sub.depth3')
    g.state.research.push(...R.research.all().filter(r => r.id.startsWith('r.course.3.')).map(r => r.id))
    for (const r of R.research.all().filter(r => r.id.startsWith('r.course.3.'))) g.state.researchLv[r.id] = r.levels ?? 1
    const quality = vi.spyOn(g, 'bestNestedP').mockReturnValue(99.99)
    expect(g.wardRequirements().find(r => r.key === 'ward.req.nested')?.params).toEqual({ p: 100 })
    expect(g.advanceWard()).toBe(false)
    quality.mockReturnValue(100)
    expect(g.advanceWard()).toBe(true)
    expect(g.state.ward).toBe(4)
  })
  it('allows a real nested construction to reach the new gate without maximum import upgrades or trials', () => {
    const g = new Game()
    g.state.ward = 3
    g.state.research = R.research.all().filter(r => (r.tier ?? 1) <= 3 && r.branch !== 'deepen').map(r => r.id)
    for (const id of g.state.research) if (id.startsWith('r.course.')) g.state.researchLv[id] = R.research.must(id).levels ?? 1
    g.state.research.push('r.d.nest'); g.state.researchLv['r.d.nest'] = 3
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades = { 'u.capacity': 24, 'a.cap': 4, 'a.depth': 1, 'a.eff': 4 }
    g.state.stars = ['s3.sub']; g.state.life.crownTotal = new Decimal(500); g.invalidate()
    let id = g.createDesign('nested leaf', layeredPentad(4))
    for (let i = 0; i < 2; i++) {
      let d = addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: .95, rot: 0, did: +id.slice(1) }).doc
      d = addShape(d, 'pent', { cx: 0, cy: 0, R: .96, rot: Math.PI / 2 }).doc
      d = addShape(d, 'circle', { cx: 0, cy: 0, r: .96 }).doc
      id = g.createDesign('nested frame', d)
    }
    expect(g.analysisFor(id)!.load).toBeLessThanOrEqual(g.stats.get('capacity'))
    expect(g.bestNestedP()).toBeGreaterThanOrEqual(100)
    expect(g.canAdvanceWard()).toBe(true)
  })
})
