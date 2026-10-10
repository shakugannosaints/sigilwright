import { afterEach, describe, expect, it, vi } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { deserialize, exportDesign, importDesign, serialize } from '../src/core/save/save'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { xfRotate, xfScale, xfTranslate } from '../src/core/sigil/xf'
import { detectCurioUncached } from '../src/content/named/curios'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'
import { gappedGauss, namedAttacks, withDirectionalNoise } from './fixtures/named-attacks'

afterEach(() => vi.restoreAllMocks())

const ctx = defaultContext({ wardTier: 6, precision: .005, capacity: 2000, symCap: 60 })
const attacks = namedAttacks()
const names = (doc: SigilDoc) => analyze(doc, ctx).named.map(n => n.id)

function moved(doc: SigilDoc): SigilDoc {
  return { ...doc, shapes: doc.shapes.map(s => {
    const def = R.primitives.must(s.prim)
    return { ...s, p: def.transform(def.transform(def.transform(s.p, xfScale(.6)), xfRotate(.371)), xfTranslate({ x: .12, y: -.07 })) }
  }) }
}

/** All normally learned finite tools/rules; no named discoveries or rewards are pre-granted. */
function toolComplete(): Game {
  const g = new Game(newState())
  g.state.ward = 6
  g.state.research = R.research.all().filter(r => !r.retired && (r.tier ?? 1) <= 6).map(r => r.id)
  g.state.researchLv['r.precision'] = R.research.must('r.precision').levels!
  for (const r of R.rules.all()) if ((r.tier ?? 1) <= 6) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  return g
}

describe('finite adversarial named witnesses', () => {
  for (const attack of attacks) it(attack.key, () => {
    expect(attack.doc.shapes.every(s => Object.values(s.p).every(Number.isFinite))).toBe(true)
    expect(new Set(attack.doc.shapes.map(s => s.id)).size).toBe(attack.doc.shapes.length)
    for (const doc of [attack.doc, { ...attack.doc, shapes: [...attack.doc.shapes].reverse() }, moved(attack.doc),
      importDesign(exportDesign(attack.key, attack.doc)).doc])
      expect(names(doc).includes(attack.id), `${attack.key}: ${attack.reason}`).toBe(attack.expected)
    const guides = { ...attack.doc, shapes: attack.doc.shapes.map(s => ({ ...s, guide: true })) }
    expect(names(guides)).not.toContain(attack.id)
  })

  it.each([.00001, .0001, .0005])('does not fill a physical Gauss gap of %s using relation tolerance', gap => {
    expect(names(gappedGauss(gap))).not.toContain('named.gauss')
  })

  it('keeps exactly joined and overlapping Gauss side pieces valid', () => {
    expect(names(gappedGauss(0))).toContain('named.gauss')
    expect(names(gappedGauss(-.0005))).toContain('named.gauss')
  })

  for (const attack of attacks.filter(a => a.id.startsWith('named.c.'))) it(`${attack.key}: cold, warm and changed evidence`, () => {
    const def = R.named.must(attack.id)
    const cases: [SigilDoc, boolean][] = [[def.sample!(), true], [attack.doc, attack.expected],
      [{ ...attack.doc, shapes: [...attack.doc.shapes].reverse() }, attack.expected], [def.sample!(), true]]
    for (const [doc, accepted] of cases) {
      const a = analyze(doc, ctx), expected = detectCurioUncached(attack.id, a.features)
      expect(Boolean(expected)).toBe(accepted)
      expect(def.detect(a.features)).toEqual(expected)
      const exposed = def.detect(a.features)
      if (exposed) exposed.splice(0, exposed.length)
      expect(def.detect(a.features)).toEqual(expected)
    }
  })

  it('highlights only the complete selected figure when off-grid noise is present', () => {
    for (const id of ['named.flower', 'named.c.twelve', 'named.c.solar', 'named.c.eight', 'named.c.beads', 'named.c.lotus', 'named.c.sun', 'named.c.triskele']) {
      const doc = withDirectionalNoise(id), found = analyze(doc, ctx).named.find(n => n.id === id)!
      expect(found, id).toBeTruthy()
      expect(found.highlight, id).not.toContain(doc.shapes[0].id)
      expect(found.highlight.every(s => doc.shapes.some(shape => shape.id === s)), id).toBe(true)
    }
  })

  it.each([9, 12, 16])('still accepts a complete %s-spoke sun with noise and reversed order', n => {
    let doc = addShape(emptyDoc(), 'ray', { x: 0, y: 0, a: .137 }).doc
    for (let i = 0; i < n; i++) doc = addShape(doc, 'ray', { x: 0, y: 0, a: i * 2 * Math.PI / n }).doc
    expect(names(doc)).toContain('named.c.sun')
    expect(names({ ...doc, shapes: [...doc.shapes].reverse() })).toContain('named.c.sun')
  })

  it.each([8, 9, 11, 16])('finds an off-centre %s-bead ring despite an extra same-size bead', n => {
    let doc = emptyDoc()
    for (const a of [.137, ...Array.from({ length: n }, (_, i) => i * 2 * Math.PI / n)])
      doc = addShape(doc, 'circle', { cx: .1 + .5 * Math.cos(a), cy: -.07 + .5 * Math.sin(a), r: .035 }).doc
    expect(names(doc)).toContain('named.c.beads')
    expect(names({ ...doc, shapes: [...doc.shapes].reverse() })).toContain('named.c.beads')
  })

  it('requires two aligned complete outlines for a polygon union, including surplus vertices', () => {
    const star = addShape(emptyDoc(), 'star', { cx: 0, cy: 0, R: .7, rot: 0, n: 8, k: 3 }).doc
    expect(names(star)).not.toContain('named.c.eight')
    const noise = addShape(star, 'square', { cx: 0, cy: 0, R: .7, rot: .137 }).doc
    expect(names(noise)).not.toContain('named.c.eight')
    const aligned = addShape(star, 'square', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
    expect(names(aligned)).toContain('named.c.eight')
  })
})

describe('adversarial discovery, tool admission and rewards', () => {
  it('cannot turn a missing twelve-slot pattern into a permanent ink floor or an instant upgrade', () => {
    const g = toolComplete(), bad = attacks.find(a => a.key === 'missing-twelve')!
    noticeAndCollect(g, g.analyzeDoc(bad.doc)); g.applyCurioFloors()
    expect(g.curioFloors()['u.ink']).toBeUndefined()
    expect(g.state.upgrades['u.ink'] ?? 0).toBe(0)
    noticeAndCollect(g, g.analyzeDoc(R.named.must(bad.id).sample!()))
    expect(g.curioFloors()['u.ink']).toBe(2)
    expect(g.state.upgrades['u.ink']).toBe(2)
  })

  it('does not pay the rhombus ascension cut for a kite even when that cut is otherwise claimable', () => {
    const g = toolComplete(), bad = attacks.find(a => a.key === 'missing-rhomb')!
    g.state.stars.push('s2.gate'); g.state.run.manaTotal = new Decimal('1e200'); g.invalidate()
    expect(g.canAscend()).toBe(true)
    const payout = g.ascendGain().mul(.2).floor()
    expect(payout.gt(0)).toBe(true)
    noticeAndCollect(g, g.analyzeDoc(bad.doc))
    expect(g.state.res.crown.eq(0)).toBe(true)
    expect(g.state.prestige.crownClaimed.eq(0)).toBe(true)
    noticeAndCollect(g, g.analyzeDoc(R.named.must(bad.id).sample!()))
    expect(g.state.res.crown.eq(payout)).toBe(true)
    expect(g.state.life.ascensions).toBe(0)
  })

  for (const attack of attacks.filter(a => !a.expected)) it(`${attack.key}: never consumes a discovery or reward`, () => {
    const g = toolComplete(), def = R.named.must(attack.id), event = vi.fn(), grants = vi.spyOn(g, 'grantCurio')
    g.bus.on('named:found', event)
    expect(g.namedReady(def.id)).toBe(true)
    const negative = g.analyzeDoc(attack.doc)
    // Pack/clone/unpack is the same geometry representation delivered by a worker.
    for (const a of [negative, unpackPreview(structuredClone(packPreview(1, negative))), g.analyzeDoc(attack.doc)]) noticeAndCollect(g, a)
    expect(g.state.named[def.id]).toBeUndefined()
    expect(event.mock.calls.some(([e]) => e.id === def.id)).toBe(false)
    if (def.minor) expect(grants.mock.calls.some(([reward]) => reward === def.minor!.reward)).toBe(false)
    const good = g.analyzeDoc(def.sample!())
    for (let pass = 0; pass < 3; pass++) noticeAndCollect(g, good)
    expect(g.state.named[def.id]).toBeGreaterThan(0)
    expect(event.mock.calls.filter(([e]) => e.id === def.id)).toHaveLength(1)
    if (def.minor) expect(grants.mock.calls.filter(([reward]) => reward === def.minor!.reward)).toHaveLength(1)
    const loaded = new Game(deserialize(serialize(g.state))), later = vi.spyOn(loaded, 'grantCurio')
    noticeAndCollect(loaded, loaded.analyzeDoc(def.sample!()))
    expect(loaded.state.named[def.id]).toBe(g.state.named[def.id])
    expect(later).not.toHaveBeenCalled()
  })

  for (const attack of attacks.filter(a => a.expected)) {
    const def = R.named.must(attack.id)
    for (const research of new Set(def.progress.primitives.map(p => R.primitives.must(p).unlock).filter((r): r is string => !!r)))
      it(`${attack.key}: a worker match still requires ${research}`, () => {
        const g = toolComplete(), ready = unpackPreview(structuredClone(packPreview(1, g.analyzeDoc(attack.doc))))
        expect(ready.named.map(n => n.id)).toContain(def.id)
        g.state.research = g.state.research.filter(r => r !== research); g.invalidate()
        expect(g.namedReady(def.id)).toBe(false)
        noticeAndCollect(g, ready)
        expect(g.state.named[def.id]).toBeUndefined()
        g.state.research.push(research); g.invalidate()
        const event = vi.fn(); g.bus.on('named:found', event)
        noticeAndCollect(g, ready); noticeAndCollect(g, ready)
        expect(g.state.named[def.id]).toBeGreaterThan(0)
        expect(event.mock.calls.filter(([e]) => e.id === def.id)).toHaveLength(1)
      })
  }
})

/** Preserve these reward/admission fixtures with an explicit player collection step. */
function noticeAndCollect(g: Game, analysis: ReturnType<Game['analyzeDoc']>): void {
  g.notice(analysis)
  for (const entry of R.named.all()) if (g.canCollectNamed(entry.id)) g.collectNamed(entry.id)
}
