import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'
import { readFileSync } from 'node:fs'
import { layeredHexagram, layeredPentad } from '../tools/simulator/extreme-designs'
import { installFastSubCache } from '../tools/simulator/fast-sub-cache'
import { clusterPoints } from '../src/core/geometry/intersect'
import { clusterPointsFast } from '../tools/simulator/fast-cluster'
import { runSim } from '../tools/simulator/sim'
import { expertPolicy } from '../tools/simulator/expert-policy'
import { subSearch } from '../tools/simulator/sub-search'
import { R } from '../src/core/registry'

describe('extreme strategy audit', () => {
  it('reuses fixed trial scores without changing feedback or ignoring changed children', () => {
    const base = new Game()
    base.state.ward = 6
    base.state.research = R.research.all().map(r => r.id)
    base.createDesign('leaf', layeredHexagram(1)); base.invalidate()
    const cached = new Game(deserialize(serialize(base.state)))
    const reference = new Game(deserialize(serialize(base.state)))
    const search = subSearch(), original = subSearch({ cacheTrials: false })
    let cachedCalls = 0, referenceCalls = 0
    const cCheck = cached.trialCheck.bind(cached), rCheck = reference.trialCheck.bind(reference)
    cached.trialCheck = (...args) => { cachedCalls++; return cCheck(...args) }
    reference.trialCheck = (...args) => { referenceCalls++; return rCheck(...args) }
    for (let pass = 0; pass < 3; pass++) {
      for (const g of [cached, reference]) {
        g.state.life.playTime += 1800
        g.state.upgrades['u.ink'] = 10 + pass; g.invalidate()
        if (pass === 2) {
          const leaf = Object.values(g.state.designs).find(d => d.name === 'audit frozen leaf')!
          g.saveDesign(leaf.id, addShape(leaf.doc, 'circle', { cx: 0, cy: 0, r: 0.9 }).doc)
        }
      }
      expect(search(cached).map(b => b.build())).toEqual(original(reference).map(b => b.build()))
      expect(cached.state.trials).toEqual(reference.state.trials)
    }
    expect(cached.state.trials['t.nest']).toBeGreaterThan(0)
    expect(cachedCalls).toBeLessThan(referenceCalls)
  })
  it('can trade mana throughput for the unfinished portfolio research bottleneck', () => {
    const base = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    base.state.flags['sim.albumNeedResearch'] = 1
    const focused = new Game(deserialize(serialize(base.state)))
    expertPolicy({ amplifiers: false })(base)
    expertPolicy({ amplifiers: false, allocate: true })(focused)
    expect(focused.rate('insight').gt(base.rate('insight'))).toBe(true)
    expect(focused.rate('mana').lt(base.rate('mana'))).toBe(true)
    expect(focused.state.life.playTime).toBe(base.state.life.playTime)
  })
  it('preserves an eligible ascension while comparing cycle yield, then takes it after the bounded window', () => {
    const g = new Game()
    g.state.ward = 3
    g.state.stars.push('s2.gate')
    g.state.run.manaTotal = g.state.run.manaTotal.add(1e10)
    g.state.run.time = 600
    g.state.life.playTime = 3600
    g.state.life.ascensions = 1
    g.invalidate()
    expect(g.canReforge()).toBe(true)
    expect(g.canAscend()).toBe(true)
    const opts = { peakAscend: true, goalAware: true, reforgeSeconds: 180, maxHours: 5 / 3600, dt: 0.5, decideEvery: 5 }
    const waiting = runSim({ ...opts, start: serialize(g.state) }).game
    expect(waiting.state.life.reforges).toBe(0)
    expect(waiting.state.life.ascensions).toBe(1)
    expect(waiting.state.run.manaTotal.gte(1e10)).toBe(true)
    waiting.state.flags['sim.ascReadyAt'] = waiting.state.life.playTime - 1800
    const reset = runSim({ ...opts, start: serialize(waiting.state) }).game
    expect(reset.state.life.reforges).toBe(0)
    expect(reset.state.life.ascensions).toBe(2)
  })
  it('keeps the requested decision cadence with fractional ticks', () => {
    for (const dt of [0.1, 0.5]) {
      let calls = 0
      runSim({ dt, decideEvery: 5, maxHours: 10 / 3600, onDecide: () => { calls++ } })
      expect(calls).toBe(2)
    }
  })
  it('preserves ordered cluster membership and moving centroids exactly', () => {
    let seed = 1729
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
    for (const tol of [0, 1e-6, 0.02, 0.2]) {
      const points = Array.from({ length: 2000 }, (_, tag) => ({ p: { x: random() * 2 - 1, y: random() * 2 - 1 }, tag }))
      // Repeated points and boundary movement deliberately exercise first-match ordering.
      points.push(...points.slice(0, 200).map(p => ({ p: { x: p.p.x + tol * 0.8, y: p.p.y }, tag: p.tag + 2000 })))
      expect(clusterPointsFast(points, tol)).toEqual(clusterPoints(points, tol))
    }
  })
  it('builds distinct nested hexagrams using editor-valid radii', () => {
    const d = layeredHexagram(12)
    expect(d.shapes.filter(s => s.prim === 'tri').length).toBeGreaterThan(2)
    expect(d.shapes.every(s => (s.p.R ?? s.p.r) >= 0.01)).toBe(true)
    const radii = d.shapes.filter(s => s.prim === 'circle').map(s => s.p.r)
    expect(new Set(radii).size).toBe(radii.length)
    expect(layeredPentad(12).shapes.every(s => (s.p.R ?? s.p.r) >= 0.01)).toBe(true)
  })

  it('memoizes analysis while preserving semantic sub deduplication', () => {
    const g = new Game(deserialize(readFileSync('tests/fixtures/sim/ch6_220h.txt', 'utf8')))
    let inner = g.createDesign('leaf', layeredHexagram(3))
    const wrap = (id: string) => addShape(emptyDoc(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
    for (let i = 0; i < 4; i++) inner = g.createDesign('shell', wrap(inner))
    let doc = emptyDoc()
    for (let i = 0; i < 7; i++) {
      const id = g.createDesign('clone', g.state.designs[inner].doc)
      doc = addShape(doc, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
    }
    const baseline = new Game(deserialize(serialize(g.state)))
    const expected = baseline.analyzeDoc(doc)
    const restore = installFastSubCache()
    try {
      const cached = g.analyzeDoc(doc)
      expect(cached.total).toBeCloseTo(expected.total, 6)
      expect(cached.load).toBeCloseTo(expected.load, 10)
      expect(cached.cores.length).toBe(expected.cores.length)
      for (const game of [g, baseline]) { game.state.upgrades['a.eff'] = (game.state.upgrades['a.eff'] ?? 0) + 1; game.invalidate() }
      // Temporarily restore the original resolver for the independent baseline.
      restore()
      const changed = baseline.analyzeDoc(doc)
      const restore2 = installFastSubCache()
      try { expect(g.analyzeDoc(doc).total).toBeCloseTo(changed.total, 6) } finally { restore2() }
    } finally { restore() }
  })

  it('preserves cycle and depth guards', () => {
    const g = new Game()
    g.state.ward = 3; g.state.research.push('r.sub'); g.state.rules['core.sub'] = 'mastered'; g.invalidate()
    const id = g.createDesign('cycle', emptyDoc())
    const d = addShape(emptyDoc(), 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: 0.95, rot: 0 }).doc
    g.saveDesign(id, d)
    const before = g.analyzeDoc(d).total
    const restore = installFastSubCache()
    try { expect(g.analyzeDoc(d).total).toBe(before); expect(g.subResolver(99, [])(Number(id.slice(1)))).toBeNull() }
    finally { restore() }
  })
})
