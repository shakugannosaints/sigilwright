import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { visibleNamed } from '../src/core/sigil/named-visibility'
import { findResonance } from '../src/core/sigil/resonance'
import { BAL } from '../src/content/economy/balance'
import { albumCheck } from '../src/content/economy/chapter6'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { packPreview, PreviewEngine } from '../src/ui/studio/preview'
import { previewHintsKey } from '../src/ui/studio/previewCache'
import { referenceAlbumCheck } from './reference/album-check'

afterEach(() => vi.restoreAllMocks())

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

describe('catalogue progression locks with assembled geometry', () => {
  it('records the flower with initial circles, no research or prior seed discovery, and pays once', () => {
    const g = new Game(newState()), n = R.named.must('named.flower')
    const doc = n.sample!(), output = g.stats.getD('output.mul')
    expect(g.state.research).toEqual([])
    expect(g.state.named['named.seed']).toBeUndefined()
    expect(doc.shapes.every(s => s.prim === 'circle' && g.isUnlocked('prim', s.prim))).toBe(true)
    expect(g.namedReady(n.id)).toBe(true)
    const event = vi.fn(); g.bus.on('named:found', event)
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    // The same construction also contains the seven-circle seed (×1.25).
    expect(g.stats.getD('output.mul').eq(output.mul(1.5).mul(1.25))).toBe(true)
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(event.mock.calls.filter(([e]) => e.id === n.id)).toHaveLength(1)
  })

  it.each([
    ['web', 1], ['cube', 1], ['seven', 1], ['eightfold', 1], ['lotus', 1],
    ['pentcusp', 4], ['hexcusp', 4], ['mandala', 4],
  ] as const)('discovers %s when its native tools first open in ward %s', (key, ward) => {
    const g = atWard(ward), n = R.named.must(`named.c.${key}`), event = vi.fn()
    g.bus.on('named:found', event)
    expect(n.minor!.tier).toBeGreaterThan(ward)
    expect(g.namedReady(n.id)).toBe(true)
    if (ward > 1) expect(atWard(ward - 1).namedReady(n.id)).toBe(false)
    for (let pass = 0; pass < 3; pass++) noticeAndCollect(g, g.analyzeDoc(n.sample!()))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(event.mock.calls.filter(([e]) => e.id === n.id)).toHaveLength(1)
  })

  it('uses only tool availability even if an imported state has later tools in an earlier ward', () => {
    const g = atWard(6), n = R.named.must('named.c.mandala')
    g.state.ward = 1; g.invalidate()
    expect(g.namedReady(n.id)).toBe(true)
    const a = g.analyzeDoc(n.sample!())
    expect(a.named.map(x => x.id)).toContain(n.id)
    noticeAndCollect(g, a)
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.state.res.seal.eq(0)).toBe(true)
  })

  for (const n of R.named.all()) for (const ward of [1, 2, 3, 4, 5, 6]) {
    it(`${n.id} · ward ${ward}`, () => {
      const g = atWard(ward), doc = assemble(n.sample!(), g)
      if (!doc) {
        expect(g.namedReady(n.id)).toBe(false)
        return
      }
      expect(doc.shapes.every(s => g.isUnlocked('prim', s.prim))).toBe(true)
      const event = vi.fn(), reward = vi.spyOn(g, 'grantCurio')
      g.bus.on('named:found', event)
      // Exploration can master interstices in one pass and enable a core-dependent
      // figure in the next. The catalogue progress gate remains independent.
      for (let pass = 0; pass < 3; pass++) noticeAndCollect(g, g.analyzeDoc(doc))
      const a = g.analyzeDoc(doc)
      expect(a.named.map(x => x.id), n.id).toContain(n.id)
      const ready = n.progress.primitives.every(id => g.isUnlocked('prim', id))
      expect(g.namedReady(n.id)).toBe(ready)
      expect(g.namedDiscovered(n.id)).toBe(true)
      expect(Boolean(g.state.named[n.id])).toBe(ready)
      expect(g.codexEntries().named.includes(`named:${n.id}`)).toBe(true)
      expect(visibleNamed(g.state.namedDiscoveries).includes(n)).toBe(true)
      expect(event.mock.calls.filter(([e]) => e.id === n.id)).toHaveLength(ready ? 1 : 0)
      for (const [id, level] of Object.entries(g.state.upgrades))
        if (!R.upgrades.must(id).visible(g.state)) expect(level, id).toBe(0)
      const rewardCount = reward.mock.calls.length, saved = serialize(g.state)
      noticeAndCollect(g, a)
      expect(reward).toHaveBeenCalledTimes(rewardCount)
      expect(serialize(g.state)).toBe(saved)
      const loaded = new Game(deserialize(saved)), loadedReward = vi.spyOn(loaded, 'grantCurio')
      noticeAndCollect(loaded, loaded.analyzeDoc(doc))
      expect(loaded.state.named[n.id]).toBe(g.state.named[n.id])
      expect(loadedReward).not.toHaveBeenCalled()
    })
  }

  for (const n of R.named.all()) for (const research of new Set(n.progress.primitives
    .map(id => R.primitives.must(id).unlock).filter((id): id is string => Boolean(id)))) {
    it(`${n.id} requires ${research} even with a complete cached match`, () => {
      const g = atWard(6), a = g.analyzeDoc(n.sample!())
      expect(a.named.map(x => x.id)).toContain(n.id)
      g.state.research = g.state.research.filter(id => id !== research)
      g.invalidate()
      expect(g.namedReady(n.id)).toBe(false)
      const event = vi.fn(); g.bus.on('named:found', event)
      noticeAndCollect(g, a)
      expect(g.state.named[n.id]).toBeUndefined()
      expect(g.namedDiscovered(n.id)).toBe(true)
      expect(event.mock.calls.some(([e]) => e.id === n.id)).toBe(false)
      g.state.research.push(research); g.invalidate()
      // Stored recognition becomes eligible without another drawing analysis.
      expect(g.collectNamed(n.id)).toBe(true)
      expect(g.state.named[n.id]).toBeGreaterThan(0)
    })
  }

  it('keeps golden geometry independent while requiring the native pentagon tool', () => {
    const g = atWard(1), n = R.named.must('named.golden'), doc = assemble(n.sample!(), g)!
    const a = g.analyzeDoc(doc), multiplier = g.stats.get('aether.mul')
    expect(a.named.map(x => x.id)).toContain(n.id)
    expect(a.cores.some(k => k.core.rule === 'core.pent')).toBe(false)
    noticeAndCollect(g, a)
    expect(g.state.named[n.id]).toBeUndefined()
    expect(g.stats.get('aether.mul')).toBe(multiplier)
    expect(g.isUnlocked('prim', 'pent')).toBe(false)
    expect(g.state.rules['core.pent']).toBe('aware')
    expect(g.researchDiscount('r.pent')).toBe(.5)
    g.state.ward = 3; g.invalidate()
    noticeAndCollect(g, a)
    expect(g.state.named[n.id]).toBeUndefined()
    g.state.research.push('r.pent'); g.invalidate()
    noticeAndCollect(g, a)
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(g.stats.get('aether.mul')).toBe(multiplier * 2)
    expect(doc.shapes.every(s => s.prim === 'segment')).toBe(true)
  })

  it('records a circle-only lotus immediately and never replays its skipped cut after a reload', () => {
    const g = atWard(1), n = R.named.must('named.c.lotus'), doc = n.sample!()
    const id = g.createDesign('prebuilt', doc), event = vi.fn()
    g.bus.on('named:found', event)
    expect(g.isUnlocked('prim', 'circle')).toBe(true)
    noticeAndCollect(g, g.analyzeDoc(doc, id))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
    expect(event.mock.calls.find(([e]) => e.id === n.id)![0].reward.cut)
      .toEqual({ layer: 'reforge', amount: '0', skipped: 'locked' })
    const loaded = new Game(deserialize(serialize(g.state)))
    loaded.state.ward = 2; loaded.state.run.manaTotal = new Decimal('1e20'); loaded.invalidate()
    expect(loaded.canReforge()).toBe(true)
    const later = vi.spyOn(loaded, 'grantCurio')
    noticeAndCollect(loaded, loaded.analyzeDoc(loaded.state.designs[id].doc, id))
    expect(loaded.state.named[n.id]).toBe(g.state.named[n.id])
    expect(later).not.toHaveBeenCalled()
    expect(loaded.state.res.stardust.eq(0)).toBe(true)
    noticeAndCollect(loaded, loaded.analyzeDoc(doc, id))
    expect(later).not.toHaveBeenCalled()
    expect(loaded.state.designs[id].doc).toEqual(doc)
  })

  it('does not derive progress from examples or require the one-click tool in a drawing', () => {
    const g = atWard(6), n = R.named.must('named.golden'), doc = assemble(n.sample!(), g)!
    vi.spyOn(n, 'sample').mockImplementation(() => { throw new Error('A preview must not decide progression') })
    expect(g.namedReady(n.id)).toBe(true)
    expect(() => g.namedProgressKey()).not.toThrow()
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
  })

  it('keeps a validly earned upgrade floor dormant until that upgrade opens, including saves and resets', () => {
    const g = new Game(newState()), n = R.named.must('named.c.squared')
    g.state.research.push('r.square')
    g.state.rules['core.square'] = 'mastered'; g.invalidate()
    const doc = n.sample!()
    expect(g.namedReady(n.id)).toBe(true)
    expect(g.isUnlocked('prim', 'hex')).toBe(false)
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.curioFloors()['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
    expect(g.state.upgrades['u.aff.water'] ?? 0).toBe(0)
    const loaded = new Game(deserialize(serialize(g.state)))
    loaded.state.research.push('r.hex'); loaded.state.rules['core.hex'] = 'mastered'; loaded.invalidate()
    loaded.tick(.01)
    expect(loaded.state.upgrades['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
    loaded.state.upgrades['u.aff.water'] = 10
    noticeAndCollect(loaded, loaded.analyzeDoc(doc)); loaded.tick(.01)
    expect(loaded.state.upgrades['u.aff.water']).toBe(10)
    loaded.state.run.manaTotal = new Decimal('1e20'); loaded.invalidate()
    expect(loaded.canReforge()).toBe(true)
    loaded.reforge()
    expect(loaded.state.upgrades['u.aff.water']).toBe(BAL.curio.squared.floor.lv)
  })

  it('does not activate future forge levels by an early pentagon assembly', () => {
    const g = atWard(1), n = R.named.must('named.c.pent5'), doc = assemble(n.sample!(), g)!
    const output = g.stats.getD('output.mul')
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeUndefined()
    expect(g.curioFloors()['f.fire']).toBeUndefined()
    expect(g.state.upgrades['f.fire'] ?? 0).toBe(0)
    expect(g.stats.getD('output.mul').eq(output)).toBe(true)
    g.state.ward = 3; g.state.research.push('r.pent'); g.invalidate()
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.state.upgrades['f.fire']).toBe(BAL.curio.pent5.floor.lv)
  })

  it('waits for the native isosceles tool and skips unity cuts without an eligible curve design', () => {
    const g = atWard(1), ids = ['named.c.rhomb', 'named.c.hourglass', 'named.c.peak']
    const docs = ids.map(id => assemble(R.named.must(id).sample!(), g)!)
    g.state.run.manaTotal = new Decimal('1e200'); g.invalidate()
    for (const doc of docs) noticeAndCollect(g, g.analyzeDoc(doc))
    for (const id of ids) expect(g.state.named[id]).toBeUndefined()
    expect(g.state.res.crown.eq(0)).toBe(true)
    expect(g.state.res.seal.eq(0)).toBe(true)
    expect(g.state.prestige.crownClaimed.eq(0)).toBe(true)
    expect(g.state.prestige.sealClaimed.eq(0)).toBe(true)
    g.state.ward = 6; g.state.research.push('r.itri'); g.state.stars.push('s2.gate'); g.invalidate()
    const event = vi.fn(); g.bus.on('named:found', event)
    for (const doc of docs) noticeAndCollect(g, g.analyzeDoc(doc))
    for (const id of ids) expect(g.state.named[id]).toBeGreaterThan(0)
    expect(g.state.res.crown.gt(0)).toBe(true)
    expect(g.state.res.seal.eq(0)).toBe(true)
    expect(g.state.life.ascensions).toBe(0)
    expect(g.state.life.unities).toBe(0)
    const paid = serialize(g.state)
    for (const doc of docs) noticeAndCollect(g, g.analyzeDoc(doc))
    expect(serialize(g.state)).toBe(paid)
    for (const id of ids) expect(event.mock.calls.filter(([e]) => e.id === id)).toHaveLength(1)
  })

  it('rejects gaps and guides after progress opens without consuming their discovery', () => {
    const g = atWard(3), n = R.named.must('named.golden'), doc = assemble(n.sample!(), g)!
    for (const d of [{ ...doc, shapes: doc.shapes.slice(2) },
      { ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }]) {
      noticeAndCollect(g, g.analyzeDoc(d))
      expect(g.state.named[n.id]).toBeUndefined()
    }
    noticeAndCollect(g, g.analyzeDoc(doc))
    expect(g.state.named[n.id]).toBeGreaterThan(0)
  })

  it('preserves existing discoveries and rewards without replay or retroactive removal', () => {
    const g = atWard(1), n = R.named.must('named.golden'), doc = assemble(n.sample!(), g)!
    g.state.named[n.id] = 123
    g.state.named['named.c.pent5'] = 456
    g.invalidate()
    const loaded = new Game(deserialize(serialize(g.state))), reward = vi.spyOn(loaded, 'grantCurio')
    const event = vi.fn(); loaded.bus.on('named:found', event)
    expect(loaded.namedReady(n.id)).toBe(false)
    const multiplier = loaded.stats.get('aether.mul')
    expect(multiplier).toBe(g.stats.get('aether.mul'))
    noticeAndCollect(loaded, loaded.analyzeDoc(doc))
    expect(loaded.state.named[n.id]).toBe(123)
    expect(loaded.state.named['named.c.pent5']).toBe(456)
    expect(loaded.curioFloors()['f.fire']).toBe(BAL.curio.pent5.floor.lv)
    expect(reward).not.toHaveBeenCalled()
    expect(event).not.toHaveBeenCalled()
  })

  it('does not let cached album geometry accept an unresearched named figure', () => {
    const g = atWard(6), doc = assemble(R.named.must('named.yantra').sample!(), g)!
    g.state.research = g.state.research.filter(id => id !== 'r.itri'); g.invalidate()
    const id = g.createDesign('assembled yantra', doc), key = g.geometryContextKey()
    expect(g.analysisFor(id)!.named.map(n => n.id)).toContain('named.yantra')
    const locked = albumCheck(g, id, 6, 3)!
    expect(locked).toEqual(referenceAlbumCheck(g, id, 6, 3))
    expect(locked.named).not.toContain('named.yantra')
    expect(locked.reqs.find(r => r.key === 'album.req.named')!.ok).toBe(false)
    const analysis = vi.spyOn(g, 'analysisFor')
    g.state.research.push('r.itri'); g.invalidate()
    // Formal research now changes the drawing-discovery observations in the preview.
    expect(g.geometryContextKey()).not.toBe(key)
    const accepted = albumCheck(g, id, 6, 3)!
    expect(accepted.named).toContain('named.yantra')
    expect(accepted.reqs.find(r => r.key === 'album.req.named')!.ok).toBe(true)
    expect(analysis).toHaveBeenCalled()
    expect(accepted).toEqual(referenceAlbumCheck(g, id, 6, 3))
  })

  it('offers flower hints from the first chapter and refreshes other hints on research changes', () => {
    const g = atWard(1), doc = R.named.must('named.flower').sample!()
    doc.shapes.at(-1)!.p.cx += .05
    const strict = g.analyzeDoc(doc)
    expect(strict.named.some(n => n.id === 'named.flower')).toBe(false)
    expect(findResonance(doc, g.ctx(), strict).some(n => n.id === 'named.flower')).toBe(true)
    const gated = () => findResonance(doc, g.ctx(), g.analyzeDoc(doc), { namedReady: id => g.namedReady(id), max: 10 })
    expect(gated().some(n => n.id === 'named.flower')).toBe(true)
    const engine = new PreviewEngine()
    const request = { id: 1, snapshot: analysisSnapshot(g), doc, namedFound: [], base: packPreview(1, strict) }
    expect(engine.hints(request, engine.hintBase(request)).some(n => n.id === 'named.flower')).toBe(true)
    g.state.ward = 3; g.invalidate()
    expect(gated().some(n => n.id === 'named.flower')).toBe(true)
    const next = { ...request, id: 2, snapshot: analysisSnapshot(g) }
    expect(engine.hints(next, engine.hintBase(next)).some(n => n.id === 'named.flower')).toBe(true)
    const h = atWard(3), before = h.geometryContextKey(), progress = h.namedProgressKey()
    h.state.research = h.state.research.filter(id => id !== 'r.star'); h.invalidate()
    expect(h.geometryContextKey()).toBe(before)
    expect(h.namedProgressKey()).not.toBe(progress)
    expect(previewHintsKey(doc, before, '', undefined, [], h.namedProgressKey()))
      .not.toBe(previewHintsKey(doc, before, '', undefined, [], progress))
  })
})

/** Preserve these reward/admission fixtures with an explicit player collection step. */
function noticeAndCollect(g: Game, analysis: ReturnType<Game['analyzeDoc']>): void {
  g.notice(analysis)
  for (const entry of R.named.all()) if (g.canCollectNamed(entry.id)) g.collectNamed(entry.id)
}
