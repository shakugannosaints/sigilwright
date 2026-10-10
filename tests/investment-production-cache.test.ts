import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { Game, designP } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import * as analysis from '../src/core/sigil/analyze'
import { circleAmp } from '../tools/simulator/growth-designs'
import { R } from '../src/core/registry'

function setup() {
  const g = new Game()
  let doc = emptyDoc()
  for (let i = 0; i < 12; i++) doc = addShape(doc, 'tri', { cx: (i % 4) * .35, cy: Math.floor(i / 4) * .35,
    R: .12, rot: Math.PI / 2 }).doc
  const did = g.createDesign('projection fixture', doc)
  const source = g.addNode('sigil', 0, 0, did)!
  const sink = g.state.blueprint.nodes.find(n => n.type === 'condenser')!
  g.connect(source, 'fire', sink.id, 'in')
  return g
}

const values = (g: Game) => Object.fromEntries(Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]))
const rates = (input: ReturnType<Game['investmentRates']>) => Object.fromEntries(Object.entries(input).map(([id, n]) => [id, n.toString()]))

describe('investment forecasts reuse only matching production geometry', () => {
  it('avoids repeating geometric analysis for an economic-only forecast', () => {
    const g = setup(), before = values(g)
    void g.produce
    const spy = vi.spyOn(analysis, 'analyze')
    try {
      expect(g.investmentRates('u.condense').mana.gt(g.rate('mana'))).toBe(true)
      expect(spy).not.toHaveBeenCalled()
      expect(values(g)).toEqual(before)
      expect(g.state.upgrades['u.condense'] ?? 0).toBe(0)
    } finally { spy.mockRestore() }
  })
  it.each(['u.condense', 'u.capacity', 'u.ink', 'f.fire'])('matches a fresh isolated forecast for %s', id => {
    const g = setup(), before = values(g)
    void g.produce
    const state = g.economicSnapshot(); state.upgrades[id] = (state.upgrades[id] ?? 0) + 1
    const expected = new Game(state).produce
    expect(rates(g.investmentRates(id))).toEqual(rates(expected))
    expect(values(g)).toEqual(before)
    expect(g.state.upgrades[id] ?? 0).toBe(0)
    if (id === 'u.capacity') expect(expected.mana.gt(g.rate('mana'))).toBe(true)
  })

  it('reuses settled supply geometry without running name recognition', () => {
    const g = setup(), before = values(g)
    g.state.flags.altar = 1; g.invalidate()
    const bp = g.state.blueprint, sink = bp.nodes.find(n => n.type === 'condenser')!
    const plan = { name: 'insight', ley: g.state.ley, blueprint: {
      nodes: bp.nodes.map(n => n.id === sink.id ? { ...n, type: 'altar' } : n), links: bp.links } }
    void g.produce
    const spy = vi.spyOn(analysis, 'analyze')
    try {
      expect(g.supplyRates(plan).insight.gt(0)).toBe(true)
      expect(spy).not.toHaveBeenCalled()
      expect(values(g)).toEqual(before)
      expect(g.state.blueprint.nodes.find(n => n.id === sink.id)?.type).toBe('condenser')
    } finally { spy.mockRestore() }
  })

  it('matches full analysis for an inscribed amplifier chain and keeps recognition available', () => {
    const g = setup()
    g.state.ward = 6; g.state.research = ['r.amplifier', 'r.ins', 'r.itri']
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.state.upgrades['u.slots'] = 3; g.invalidate()
    const source = g.state.blueprint.nodes.find(n => n.type === 'sigil')!
    const amp = g.createDesign('chain', circleAmp(12, 0, 'TUUW'))
    const sink = g.state.blueprint.nodes.find(n => n.type === 'condenser')!
    const nodes = [source, ...Array.from({ length: 3 }, (_, i) => ({ id: `amp-${i}`, type: 'sigil', design: amp,
      x: i + 1, y: 0, cfg: { separate: 1 } })), sink]
    const links = Array.from({ length: 4 }, (_, i) => ({ id: `wire-${i}`, from: i ? `amp-${i - 1}` : source.id,
      fromPort: 'fire', to: i < 3 ? `amp-${i}` : sink.id, toPort: 'in' }))
    g.setBlueprint({ nodes, links })
    const full = new Game(g.economicSnapshot())
    full.productionShape = id => {
      const a = full.analysisFor(id)
      return a && { ...a, quality: designP(a) }
    }
    expect(rates(g.produce)).toEqual(rates(full.produce))
    expect(g.productionShape(amp)?.m).toBe(full.analysisFor(amp)?.m)
    expect(g.productionShape(amp)?.T).toBe(full.analysisFor(amp)?.T)
    // A lightweight flow does not expose a complete recognition result.
    const compact = g.productionShape(amp)
    expect(g.peekAnalysis(amp)).toBeUndefined()
    expect(g.analysisFor(amp)?.named).toEqual(full.analysisFor(amp)?.named)
    expect(g.productionShape(amp)).toBe(compact)
  })

  it('invalidates settled production when a referenced child drawing changes', () => {
    const g = setup()
    g.state.ward = 3; g.state.research = ['r.sub']
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
    const child = g.createDesign('child', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
    const doc = addShape(emptyDoc(), 'sub', { cx: 0, cy: 0, r: 1, rot: 0, did: Number(child.slice(1)) }).doc
    const parent = g.createDesign('parent', doc), before = g.productionShape(parent)
    g.saveDesign(child, addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
    const next = g.productionShape(parent), full = g.analysisFor(parent)!
    expect(next).not.toBe(before)
    expect(next?.output).toEqual(full.output)
    expect(next?.geometricFour).toBe(full.geometricFour)
  })

  it('preserves a real named discovery after lightweight production', () => {
    const g = new Game()
    g.state.ward = 6; g.state.upgrades['u.capacity'] = 10
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered'])); g.invalidate()
    const id = g.createDesign('gauss', R.named.must('named.gauss').sample!())
    void g.productionShape(id)
    expect(g.peekAnalysis(id)).toBeUndefined()
    expect(g.state.named['named.gauss']).toBeUndefined()
    const spy = vi.spyOn(analysis, 'analyze')
    const full = g.analysisFor(id)!
    expect(spy).not.toHaveBeenCalled(); spy.mockRestore()
    expect(full.named.some(n => n.id === 'named.gauss')).toBe(true)
    const expected = g.analyzeDoc(g.state.designs[id].doc, id)
    for (const key of ['kind', 'output', 'm', 'T', 'load', 'cores', 'lines', 'unknown', 'pending', 'named', 'eta', 'capacity', 'geometricFour'] as const)
      expect(full[key]).toEqual(expected[key])
    g.notice(full)
    expect(g.namedDiscovered('named.gauss')).toBe(true)
    expect(g.namedCollected('named.gauss')).toBe(false)
  })
})
