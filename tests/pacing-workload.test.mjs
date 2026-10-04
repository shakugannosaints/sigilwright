import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { pacingWorkload, meaningfulConfigurationChanges, drawingConfigurationKey } from '../tools/simulator/pacing-workload.mjs'

describe('recorded manual workload', () => {
  it('counts manual resets beside bulk groups and excludes automatic recovery', () => {
    const run = { hours: 1, freshSave: true, chapters: [{ ward: 4, hours: 0, duration: 1 }],
      purchases: [1, 2].map(level => ({ t: 10, ward: 4, method: 'buyUpgrade', id: 'u.ink', cost: { mana: 1 }, level, automated: false })),
      configurations: [{ t: 10, ward: 4, automated: false }, { t: 20, ward: 4, automated: true }],
      resets: [{ t: 10, ward: 4, method: 'unify', automated: false }, { t: 20, ward: 4, method: 'ascend', automated: true }] }
    const result = pacingWorkload(run)
    expect(result.groups).toBe(3)
    expect(result.resets).toEqual({ manual: 1, automatic: 1, unclassified: 0 })
    expect(result.chapters[0].entryFiveMinutes).toBe(3)
    expect(result.completeness).toBe('purchases-configurations-and-resets')
  })
  it('marks old reset records as unclassified instead of silently assigning them to automation', () => {
    const result = pacingWorkload({ hours: 1, configurations: [], resets: [{ t: 10, method: 'unify' }] })
    expect(result.groups).toBe(0)
    expect(result.resets.unclassified).toBe(1)
    expect(result.resetsClassified).toBe(false)
    expect(result.completeness).toBe('purchases-and-configurations-lower-bound')
  })
  it('does not charge unobserved time before a resumed checkpoint', () => {
    const result = pacingWorkload({ freshSave: false, hours: 147, chapters: [{ ward: 6, hours: 144, duration: 3 }], configurations: [], resets: [] })
    expect(result.observedFromHours).toBe(144)
    expect(result.windows.fiveMinutes.windows).toBe(176)
    expect(result.windows.fiveMinutes.busiest[0].fromHours).toBe(144)
  })
  it('recognizes improved amplifier drawings while excluding minor routing and automatic supply switches', () => {
    const same = { design: 'main', mainAmplifiers: 4, aetherAmplifiers: 4, aetherSlots: 1, leySites: 6, leyMultiplier: 2 }
    const rows = [
      { ...same, t: 0, blueprint: 'original', drawingConfiguration: '197-circles' },
      { ...same, t: 30, blueprint: 'new-weight', drawingConfiguration: '197-circles', leyMultiplier: 2.001 },
      { ...same, t: 60, blueprint: 'aether-phase', drawingConfiguration: '197-circles', automated: true },
      { ...same, t: 90, blueprint: 'larger-amplifier', drawingConfiguration: '198-circles' },
    ]
    expect(meaningfulConfigurationChanges(rows).map(c => c.t)).toEqual([0, 90])
    expect(meaningfulConfigurationChanges(rows.map(({ drawingConfiguration, ...old }) => old)).map(c => c.t)).toEqual([0])
  })
  it('keeps a selected supply portfolio stable across phases and detects amplifier and referenced-child edits', () => {
    const g = new Game(); g.state.ward = 3; g.state.research = ['r.sub', 'r.amplifier']; g.state.upgrades['u.slots'] = 1; g.invalidate()
    const child = g.createDesign('child', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc)
    const ampDoc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc
    const amp = g.createDesign('amp', ampDoc)
    const parent = g.createDesign('parent', addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .6, rot: 0 }).doc)
    const a = { nodes: [{ id: 'main', type: 'sigil', design: child, x: 0, y: 0 }], links: [] }
    const b = { nodes: [{ id: 'parent', type: 'sigil', design: parent, x: 0, y: 0 }, { id: 'amp', type: 'sigil', design: amp, x: 1, y: 0 }], links: [] }
    expect(g.saveSupplyPlan('fire', 'fire', a, g.state.ley)).toBe(true)
    expect(g.saveSupplyPlan('insight', 'insight', b, g.state.ley)).toBe(true)
    g.setAutomation({ supply: true }); g.setBlueprint(a)
    const cache = new Map(), digest = value => value
    const original = drawingConfigurationKey(g, digest, cache)
    const active = drawingConfigurationKey(g, digest, cache, false)
    // An existing joint configuration is not itself a saved pure phase.
    g.setBlueprint({ nodes: [a.nodes[0], b.nodes[1]], links: [] })
    expect(drawingConfigurationKey(g, digest, cache)).toBe(original)
    expect(drawingConfigurationKey(g, digest, cache, false)).not.toBe(active)
    g.setBlueprint(b)
    expect(drawingConfigurationKey(g, digest, cache)).toBe(original)
    g.state.upgrades['u.condense'] = 20; g.invalidate()
    expect(drawingConfigurationKey(g, digest, cache)).toBe(original)
    g.saveDesign(amp, addShape(ampDoc, 'circle', { cx: 0, cy: 0, r: .6 }).doc)
    const improvedAmp = drawingConfigurationKey(g, digest, cache)
    expect(improvedAmp).not.toBe(original)
    g.saveDesign(child, addShape(g.state.designs[child].doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc)
    expect(drawingConfigurationKey(g, digest, cache)).not.toBe(improvedAmp)
  })
  it('excludes automatic joint-to-pure transitions while recording manual combinations of known drawings', () => {
    const same = { design: 'root', drawingConfiguration: 'known-portfolio', mainAmplifiers: 1, aetherSlots: 1 }
    const rows = [
      { ...same, t: 0, activeDrawingConfiguration: 'joint' },
      { ...same, t: 30, activeDrawingConfiguration: 'pure', automated: true },
      { ...same, t: 60, activeDrawingConfiguration: 'manual-recombine' },
    ]
    expect(meaningfulConfigurationChanges(rows).map(c => c.t)).toEqual([0, 60])
  })
})
