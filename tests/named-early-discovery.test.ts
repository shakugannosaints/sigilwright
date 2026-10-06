import Decimal from 'break_eternity.js'
import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { namedToolsReady, visibleNamed } from '../src/core/sigil/named-visibility'
import { BAL } from '../src/content/economy/balance'

/** Learned tools, precision and chart entries available within this ward. */
function atWard(ward: number): Game {
  const g = new Game(newState())
  g.state.ward = ward
  g.state.research = R.research.all().filter(r => !r.retired && (r.tier ?? 1) <= ward).map(r => r.id)
  g.state.researchLv['r.precision'] = R.research.must('r.precision').levels!
  g.state.stars = R.stars.all().filter(s => (s.tier ?? 1) <= ward && g.skyOpen(s.sky ?? 'I')).map(s => s.id)
  for (const r of R.research.all()) if (g.hasResearch(r.id)) {
    for (const id of r.unlocks.rules ?? []) g.state.rules[id] = 'mastered'
    for (const rule of R.rules.all()) if (rule.research === r.id) g.state.rules[rule.id] = 'mastered'
  }
  g.invalidate()
  return g
}

/** Genuine segment-tool strokes can replace straight outlines, never sampled curves. */
function assemble(doc: SigilDoc, g: Game): SigilDoc | null {
  let d: SigilDoc = { ...emptyDoc(), ins: doc.ins }
  for (const s of doc.shapes) {
    const def = R.primitives.must(s.prim), geom = def.geom(s.p)
    if (!def.nested && !geom.arc && !geom.curve && geom.curves.every(c => c.t === 'seg') && g.isUnlocked('prim', 'segment')) {
      for (const c of geom.curves) if (c.t === 'seg') {
        d = addShape(d, 'segment', { x1: c.b.x, y1: c.b.y, x2: c.a.x, y2: c.a.y }, { guide: s.guide }).doc
      }
    } else {
      if (!g.isUnlocked('prim', s.prim)) return null
      d = addShape(d, s.prim, s.p, { guide: s.guide }).doc
    }
  }
  return d
}

describe('early catalogue discoveries from available construction tools', () => {
  for (const n of R.named.all()) for (const ward of [1, 2, 3, 4, 5, 6]) {
    it(`${n.id} · ward ${ward}`, () => {
      const g = atWard(ward), doc = assemble(n.sample!(), g)
      if (!doc) {
        expect(namedToolsReady(n, p => g.isUnlocked('prim', p))).toBe(false)
        return
      }
      expect(doc.shapes.every(s => g.isUnlocked('prim', s.prim))).toBe(true)
      const event = vi.fn(), reward = vi.spyOn(g, 'grantCurio')
      g.bus.on('named:found', event)
      // The studio recomputes after exploration masters interstices or other
      // prerequisites. A dependent figure can become discoverable next pass.
      for (let pass = 0; pass < 3; pass++) g.notice(g.analyzeDoc(doc))
      const a = g.analyzeDoc(doc)
      expect(a.named.map(x => x.id), JSON.stringify({ precision: g.precision(),
        interstice: g.state.rules['core.interstice'], cores: a.cores.map(k => ({
          r: k.core.circumR, center: k.core.center, rule: k.core.rule })),
        inactive: a.features.shapes.filter(s => !s.active).map(s => [s.id, s.reason]) })).toContain(n.id)
      expect(g.state.named[n.id]).toBeGreaterThan(0)
      expect(g.codexEntries().named).toContain(`named:${n.id}`)
      expect(visibleNamed(g.state.named)).toContain(n)
      expect(event.mock.calls.filter(([e]) => e.id === n.id)).toHaveLength(1)
      // Hidden upgrade levels cannot become active merely by drawing their curio.
      for (const [id, level] of Object.entries(g.state.upgrades)) {
        if (!R.upgrades.must(id).visible(g.state)) expect(level, id).toBe(0)
      }
      const rewardCount = reward.mock.calls.length, saved = serialize(g.state)
      g.notice(a)
      expect(reward).toHaveBeenCalledTimes(rewardCount)
      expect(event.mock.calls.filter(([e]) => e.id === n.id)).toHaveLength(1)
      expect(serialize(g.state)).toBe(saved)
      const loaded = new Game(deserialize(saved)), loadedReward = vi.spyOn(loaded, 'grantCurio')
      loaded.notice(loaded.analyzeDoc(doc))
      expect(loaded.state.named[n.id]).toBe(g.state.named[n.id])
      expect(loadedReward).not.toHaveBeenCalled()
    })
  }

  it('allows a dusty golden figure without granting pentagon cores or its tools', () => {
    const g = atWard(1), n = R.named.must('named.golden')
    expect(namedToolsReady(n, p => g.isUnlocked('prim', p))).toBe(false)
    const a = g.analyzeDoc(assemble(n.sample!(), g)!)
    expect(a.named.map(x => x.id)).toContain(n.id)
    expect(a.cores.some(k => k.core.rule === 'core.pent')).toBe(false)
    const multiplier = g.stats.get('aether.mul')
    g.notice(a)
    expect(g.stats.get('aether.mul')).toBe(multiplier * 2)
    expect(g.isUnlocked('prim', 'pent')).toBe(false)
    expect(g.state.rules['core.pent']).toBe('unknown')
    expect(g.state.ward).toBe(1)
  })

  it('keeps an early floor dormant until its upgrade opens, including save and reset', () => {
    const g = new Game(newState()), n = R.named.must('named.c.squared')
    g.state.research.push('r.square')
    g.state.rules['core.square'] = 'mastered'; g.invalidate()
    const doc = assemble(n.sample!(), g)!
    expect(g.isUnlocked('prim', 'hex')).toBe(false)
    g.notice(g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.curioFloors()['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
    expect(g.state.upgrades['u.aff.water'] ?? 0).toBe(0)
    const loaded = new Game(deserialize(serialize(g.state)))
    loaded.state.research.push('r.hex'); loaded.state.rules['core.hex'] = 'mastered'; loaded.invalidate()
    loaded.tick(.01)
    expect(loaded.state.upgrades['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
    loaded.state.upgrades['u.aff.water'] = 10
    loaded.notice(loaded.analyzeDoc(doc)); loaded.tick(.01)
    expect(loaded.state.upgrades['u.aff.water']).toBe(10)
    loaded.state.run.manaTotal = new Decimal('1e20'); loaded.invalidate()
    expect(loaded.canReforge()).toBe(true)
    loaded.reforge()
    expect(loaded.state.upgrades['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
  })

  it('stores an early pentagon curio without turning on its forge multiplier', () => {
    const g = atWard(1), n = R.named.must('named.c.pent5'), doc = assemble(n.sample!(), g)!
    expect(namedToolsReady(n, p => g.isUnlocked('prim', p))).toBe(false)
    const output = g.stats.getD('output.mul')
    g.notice(g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.state.upgrades['f.fire'] ?? 0).toBe(0)
    expect(g.stats.getD('output.mul').eq(output)).toBe(true)
    const loaded = new Game(deserialize(serialize(g.state)))
    loaded.state.ward = 2; loaded.invalidate(); loaded.tick(.01)
    expect(loaded.state.upgrades['f.fire']).toBe(BAL.curio.pent5.floor.lv)
    expect(loaded.stats.getD('output.mul').gt(output)).toBe(true)
    const reward = vi.spyOn(loaded, 'grantCurio')
    loaded.notice(loaded.analyzeDoc(doc))
    expect(reward).not.toHaveBeenCalled()
  })

  it('does not let a prebuilt figure bypass the ascension gate in ward II', () => {
    const g = atWard(1)
    g.state.ward = 2; g.state.run.manaTotal = new Decimal('1e200'); g.invalidate()
    expect(g.state.stars).not.toContain('s2.gate')
    g.notice(g.analyzeDoc(assemble(R.named.must('named.c.rhomb').sample!(), g)!))
    expect(g.state.named['named.c.rhomb']).toBeGreaterThan(0)
    expect(g.state.res.crown.eq(0)).toBe(true)
    expect(g.state.life.crownTotal.eq(0)).toBe(true)
    expect(g.canAscend()).toBe(false)
  })

  it('does not mint locked prestige resources, even with enormous mana', () => {
    const g = atWard(1)
    g.state.run.manaTotal = new Decimal('1e200'); g.invalidate()
    for (const id of ['named.c.rhomb', 'named.c.hourglass', 'named.c.peak']) {
      g.notice(g.analyzeDoc(assemble(R.named.must(id).sample!(), g)!))
      expect(g.state.named[id]).toBeGreaterThan(0)
    }
    expect(g.state.res.crown.eq(0)).toBe(true)
    expect(g.state.res.seal.eq(0)).toBe(true)
    expect(g.state.prestige.crownClaimed.eq(0)).toBe(true)
    expect(g.state.prestige.sealClaimed.eq(0)).toBe(true)
    expect(g.state.life.ascensions).toBe(0)
    expect(g.state.life.unities).toBe(0)
    expect(g.state.ward).toBe(1)
    // Advances are fractions of the current payout, not a future entitlement.
    g.state.ward = 4; g.state.stars.push('s2.gate'); g.invalidate()
    expect(g.unityGain().gt(0)).toBe(true)
    const reward = vi.spyOn(g, 'grantCurio')
    for (const id of ['named.c.rhomb', 'named.c.hourglass', 'named.c.peak'])
      g.notice(g.analyzeDoc(assemble(R.named.must(id).sample!(), g)!))
    expect(reward).not.toHaveBeenCalled()
  })

  it('rejects unfinished or all-guide early constructions without consuming their discovery', () => {
    const g = atWard(1), n = R.named.must('named.golden'), doc = assemble(n.sample!(), g)!
    for (const d of [{ ...doc, shapes: doc.shapes.slice(2) },
      { ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }]) {
      g.notice(g.analyzeDoc(d))
      expect(g.state.named[n.id]).toBeUndefined()
    }
    g.notice(g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
  })
})
