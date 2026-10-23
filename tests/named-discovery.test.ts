import Decimal from 'break_eternity.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { visibleNamed } from '../src/core/sigil/named-visibility'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

afterEach(() => vi.restoreAllMocks())

function goldenSegments() {
  let doc = emptyDoc()
  for (const shape of R.named.must('named.golden').sample!().shapes)
    for (const curve of R.primitives.must(shape.prim).geom(shape.p).curves)
      if (curve.t === 'seg') doc = addShape(doc, 'segment', {
        x1: curve.a.x, y1: curve.a.y, x2: curve.b.x, y2: curve.b.y,
      }).doc
  return doc
}

describe('recognition followed by explicit catalogue collection', () => {
  it('does not accept unknown IDs or undiscovered entries despite available tools', () => {
    const g = new Game(newState())
    for (const id of ['missing', 'named.seed']) {
      expect(g.namedDiscovered(id)).toBe(false)
      expect(g.canCollectNamed(id)).toBe(false)
      expect(g.collectNamed(id)).toBe(false)
      expect(g.namedCollected(id)).toBe(false)
    }
    expect(g.collectNamed('missing', true)).toBe(false)
  })

  it('records a worker match once without applying a permanent bonus or granting a reward', () => {
    const g = new Game(newState()), id = 'named.flower'
    const before = g.stats.getD('output.mul'), found = vi.fn(), discovered = vi.fn()
    const grant = vi.spyOn(g, 'grantCurio')
    g.bus.on('named:found', found); g.bus.on('named:discovered', discovered)
    const a = unpackPreview(structuredClone(packPreview(1, g.analyzeDoc(R.named.must(id).sample!()))))
    g.notice(a); g.notice(a)
    expect(g.namedDiscovered(id)).toBe(true)
    expect(g.namedCollected(id)).toBe(false)
    expect(g.canCollectNamed(id)).toBe(true)
    expect(g.stats.getD('output.mul').eq(before)).toBe(true)
    expect(grant).not.toHaveBeenCalled()
    expect(found).not.toHaveBeenCalled()
    expect(discovered.mock.calls.filter(([e]) => e.id === id)).toHaveLength(1)
    expect(g.collectNamed(id)).toBe(true)
    expect(g.stats.getD('output.mul').eq(before.mul(1.5))).toBe(true)
    expect(g.namedCollected('named.seed')).toBe(false)
    expect(g.collectNamed(id)).toBe(false)
    expect(found).toHaveBeenCalledTimes(1)
  })

  it('retains early hand-built discovery after deleting its drawing and waits for native tools', () => {
    const g = new Game(newState()), id = 'named.golden'
    g.state.research.push('r.segment'); g.invalidate()
    const doc = goldenSegments(), design = g.createDesign('early golden', doc)
    expect(doc.shapes.every(s => g.isUnlocked('prim', s.prim))).toBe(true)
    const before = g.stats.get('aether.mul')
    g.notice(g.analyzeDoc(doc, design))
    expect(g.namedDiscovered(id)).toBe(true)
    expect(g.namedMissingPrimitives(id)).toContain('pent')
    expect(g.canCollectNamed(id)).toBe(false)
    expect(g.collectNamed(id)).toBe(false)
    expect(g.stats.get('aether.mul')).toBe(before)
    expect(g.deleteDesign(design)).toBe(true)
    const loaded = new Game(deserialize(serialize(g.state)))
    expect(loaded.namedDiscovered(id)).toBe(true)
    loaded.state.ward = 3; loaded.invalidate()
    expect(loaded.collectNamed(id)).toBe(false)
    loaded.state.research.push('r.pent'); loaded.invalidate()
    expect(loaded.namedMissingPrimitives(id)).toEqual(['star'])
    expect(loaded.collectNamed(id)).toBe(false)
    loaded.state.research.push('r.star'); loaded.invalidate()
    expect(loaded.namedMissingPrimitives(id)).toEqual([])
    expect(loaded.collectNamed(id)).toBe(true)
    expect(loaded.stats.get('aether.mul')).toBe(before * 2)
  })

  it('creates dormant curio rights and settles instant rewards only on first collection', () => {
    const g = new Game(newState()), id = 'named.c.trio', grant = vi.spyOn(g, 'grantCurio')
    g.notice(g.analyzeDoc(R.named.must(id).sample!()))
    expect(g.curioFloors()['u.aff.fire']).toBeUndefined()
    expect(grant).not.toHaveBeenCalled()
    g.state.flags.altar = 1; g.invalidate()
    expect(g.collectNamed(id)).toBe(true)
    expect(g.state.upgrades['u.aff.fire']).toBe(2)
    expect(grant).toHaveBeenCalledTimes(1)
    const loaded = new Game(deserialize(serialize(g.state))), later = vi.spyOn(loaded, 'grantCurio')
    loaded.notice(loaded.analyzeDoc(R.named.must(id).sample!()))
    expect(loaded.collectNamed(id)).toBe(false)
    expect(later).not.toHaveBeenCalled()
  })

  it('rejects payment for discovered entries and collects for free even without funds', () => {
    const g = new Game(newState()), id = 'named.seed'
    g.state.res.insight = new Decimal('1e100')
    g.notice(g.analyzeDoc(R.named.must(id).sample!()))
    const before = g.state.res.insight
    expect(g.canPurchaseNamed(id)).toBe(false)
    expect(g.purchaseNamed(id)).toBe(false)
    expect(g.state.res.insight.eq(before)).toBe(true)
    g.state.res.insight = new Decimal(0)
    expect(g.collectNamed(id)).toBe(true)
    expect(g.state.res.insight.eq(0)).toBe(true)
  })

  it('still permits paid collection for unseen public entries and preserves legacy collection', () => {
    const g = new Game(newState()), id = 'named.seed'
    g.state.res.insight = new Decimal('1e100')
    expect(g.namedDiscovered(id)).toBe(false)
    expect(g.collectNamed(id)).toBe(false)
    expect(g.purchaseNamed(id)).toBe(true)
    expect(g.namedDiscovered(id)).toBe(true)
    expect(g.namedCollected(id)).toBe(true)
    g.state.named['named.golden'] = 123
    expect(g.namedReady('named.golden')).toBe(false)
    expect(g.namedDiscovered('named.golden')).toBe(true)
    expect(g.namedCollected('named.golden')).toBe(true)
    expect(g.collectNamed('named.golden')).toBe(false)
  })

  it('reveals hidden entries through actual discovery before collection and rejects guides', () => {
    const g = new Game(newState()), id = 'named.gauss', def = R.named.must(id)
    expect(visibleNamed(g.state.namedDiscoveries)).not.toContain(def)
    expect(g.purchaseNamed(id)).toBe(false)
    const doc = def.sample!()
    g.notice(g.analyzeDoc({ ...doc, shapes: doc.shapes.map(s => ({ ...s, guide: true })) }))
    expect(g.namedDiscovered(id)).toBe(false)
    g.notice(g.analyzeDoc(doc))
    expect(g.namedDiscovered(id)).toBe(true)
    expect(g.namedCollected(id)).toBe(false)
    expect(visibleNamed(g.state.namedDiscoveries)).toContain(def)
    expect(g.codexEntries().named).toContain(`named:${id}`)
  })
})

/** A real six-point complete quadrilateral; only facility coordinates are supplied. */
function leyQuad(g: Game) {
  const points = [[0, 0], [0, .3], [0, .6], [.3, 0], [-.3, 0], [-.1, .4]]
    .map(([x, y], i) => ({ id: `point-${i}`, x, y, gen: true }))
  vi.spyOn(g, 'leyPoints').mockReturnValue(points)
  g.setLey({ pos: {}, lines: [
    { id: 'v', a: { x: 0, y: -.3 }, b: { x: 0, y: .9 } },
    { id: 'h', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } },
    { id: 'd', a: { x: -.3, y: .6 }, b: { x: .6, y: -.3 } },
    { id: 's', a: { x: -.45, y: -.3 }, b: { x: .15, y: .9 } },
  ] })
}

describe('ley discovery and collection', () => {
  it('keeps early geometric evidence while requiring the map and its research to collect', () => {
    const g = new Game(newState()); leyQuad(g)
    expect(g.ley().named).toContain('quad')
    expect(g.namedDiscovered('quad', true)).toBe(true)
    expect(g.namedCollected('quad', true)).toBe(false)
    expect(g.collectNamed('quad', true)).toBe(false)
    g.setLey({ pos: {}, lines: [] })
    g.state.ward = 5; g.invalidate()
    expect(g.collectNamed('quad', true)).toBe(false)
    g.state.research.push('r.ley'); g.invalidate()
    expect(g.collectNamed('quad', true)).toBe(true)
    expect(g.namedCollected('quad', true)).toBe(true)
    expect(g.collectNamed('quad', true)).toBe(false)
  })

  it('applies a major ley bonus only after collection and only while its layout matches', () => {
    const g = new Game(newState()); g.state.ward = 5
    g.state.research.push('r.ley'); g.invalidate(); leyQuad(g)
    const before = g.ley()
    expect(before.named).toContain('quad')
    expect(g.collectNamed('quad', true)).toBe(true)
    const after = g.ley()
    expect(after.mean).toBeGreaterThan(before.mean)
    expect(after.namedMembers.quad).toHaveLength(6)
    expect(Object.values(after.byFamily['named.quad']).every(value => value > 0)).toBe(true)
    g.setLey({ pos: {}, lines: [] })
    expect(g.namedCollected('quad', true)).toBe(true)
    expect(g.ley().named).not.toContain('quad')
    expect(g.ley().mean).toBe(1)
  })
})
