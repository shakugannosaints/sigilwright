import { describe, expect, it } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game, designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { StatSheet } from '../src/core/stats/stats'
import { addShape } from '../src/core/sigil/ops'
import { ELEMENTS, emptyDoc } from '../src/core/sigil/types'
import { amplifierInkBonus, paintInterval } from '../src/core/ink/pigment'
import { layeredFlow, zeroFlow, type Flow } from '../src/core/graph/types'
import { analyze } from '../src/core/sigil/analyze'
import { amplifierElementMultiplier } from '../src/content/economy/nodes'
import { serialize, deserialize } from '../src/core/save/save'
import { EconomicPreviewEngine } from '../src/ui/studio/economicPreviewEngine'
import { solvedProduction } from '../src/ui/studio/metrics'

const circle = () => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc
const paint = (doc = circle(), amount = 10) => ({ ...doc, shapes: doc.shapes.map(s => paintInterval(s, .1, .3, { fire: amount })) })
const numbers = (n: number) => Object.fromEntries(ELEMENTS.map(e => [e, n])) as Record<typeof ELEMENTS[number], number>

describe('amplifier color affinity', () => {
  it('keeps geometry fixed while specializing the extra gain, including worker previews and paid reloads', () => {
    const g = new Game(), base = circle()
    // Economic checkpoint only: the entry lifecycle is covered by ink-world.
    g.state.inkWorld = { version: 1, enteredAt: 0, sourceId: '', sourceDoc: base,
      usage: { capacity: 100, precision: .00001, symCap: 12, junctionCap: 100, ward: 6, subDepth: 1 } }
    g.state.flags['ink.0'] = 1; g.state.flags['tool.prim.circle'] = 1
    g.state.research.push('r.ink.foundation', 'r.ink.fire')
    g.state.res['ink.fire'] = new Decimal(10); g.invalidate()
    const id = g.createDesign('染色增幅阵', base), before = g.productionShape(id)!, doc = paint()
    const snapshot = serialize(g.state)
    const worker = new EconomicPreviewEngine().evaluate({ seq: 1, snapshot, doc, id, inspect: true, compare: true })
    const preview = worker.economy!.amplifierInk!
    expect(preview.gain.fire).toBeGreaterThan(preview.gain.water)
    expect(worker.baseline!.economy!.amplifierInk).toBeUndefined()
    expect(serialize(g.state)).toBe(snapshot)
    expect(solvedProduction(g.analysisFor(id)!, worker).economy!.amplifierInk).toEqual(preview)
    expect(g.saveDesign(id, doc)).toBe(true)
    expect(g.state.res['ink.fire'].eq(0)).toBe(true)
    const current = g.productionShape(id)!
    expect(current.quality).toBe(before.quality)
    expect(current.m).toBe(before.m); expect(current.T).toBe(before.T)
    expect(designP(g.analysisFor(id)!)).toBe(before.quality)
    expect(current.economy!.amplifierInk).toEqual(preview)
    const reload = new Game(deserialize(serialize(g.state)))
    expect(reload.productionShape(id)!.economy!.amplifierInk).toEqual(preview)
    expect(amplifierElementMultiplier({ m: 3, economy: { amplifierInk: { gain: numbers(1.5), dose: numbers(10), shapeIds: [] } } }, 'fire')).toBe(4)
    g.state.inkWorld = undefined; g.invalidate()
    expect(g.productionShape(id)!.economy!.amplifierInk).toBeUndefined()
  })

  it('excludes auxiliary, out-of-bounds and noncontributing ink and counts rule overlaps once', () => {
    const g = new Game(), base = circle(), a = analyze(base, g.ctx())
    const extra = paint().shapes[0]
    const invalid = { ...base, shapes: [base.shapes[0], { ...extra, id: 'outside', seq: 2, p: { ...extra.p, cx: 10 } }, { ...extra, id: 'guide', seq: 3, guide: true }] }
    expect(amplifierInkBonus(invalid, analyze(invalid, g.ctx()), 1)).toBeUndefined()
    const ray = addShape(base, 'ray', { x: .2, y: 0, a: 0 }).doc
    const paintedRay = { ...ray, shapes: ray.shapes.map(s => s.prim === 'ray' ? paintInterval(s, 0, 1, { fire: 100 }) : s) }
    expect(amplifierInkBonus(paintedRay, analyze(paintedRay, { ...g.ctx(), ruleState: () => 'unknown' }), 1)).toBeUndefined()
    const doc = paint(), once = amplifierInkBonus(doc, a, 1)!
    const duplicateRules = { ...a, lines: [...a.lines, ...Array.from({ length: 3 }, (_, i) => ({ rule: `test${i}`, phase: 'global' as const, state: 'mastered' as const, active: true, ampMul: 2, highlight: [base.shapes[0].id], points: [] }))] }
    expect(amplifierInkBonus(doc, duplicateRules, 1)).toEqual(once)
    expect(once.dose.fire).toBeCloseTo(10)
    const more = amplifierInkBonus(paint(base, 100), a, 1)!
    expect(more.gain.fire - 1).toBeLessThan((once.gain.fire - 1) * 10)
    const duplicate = { ...base, shapes: [base.shapes[0], { ...extra, id: 'duplicate', seq: 2 }] }
    expect(amplifierInkBonus(duplicate, analyze(duplicate, g.ctx()), 1)).toBeUndefined()
    const mix = (amounts: { fire: number; water: number } | { steam: number }) => ({ ...base,
      shapes: base.shapes.map(s => paintInterval(s, .1, .3, amounts)) })
    const overlay = amplifierInkBonus(mix({ fire: 1, water: 1 }), a, 1)!
    const premixed = amplifierInkBonus(mix({ steam: 2 }), a, 1)!
    for (const e of ELEMENTS) expect(overlay.gain[e]).toBeCloseTo(premixed.gain[e], 12)
  })

  it('keeps one shared capacity and respects blocked depth, attenuation and extreme input', () => {
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), ['output.mul', 'ampT.mul', 'amp.chain', 'amp.fullDepth', 'amp.efficiency', 'amp.follow'].map((stat, i) => ({
      stat, op: 'set' as const, value: [1, 1, 2, 1, .5, 0][i], source: 'test',
    })))
    const ink = { gain: { ...numbers(1), fire: 1.5 }, dose: numbers(1), shapeIds: [] }
    const env = { stats, unit: new Decimal(1), aetherUnit: new Decimal(1), inv: 1, k: 1,
      analysis: { kind: 'amplifier' as const, m: 3, T: 100, output: numbers(0), geometricFour: 0,
        economy: { amplifierInk: ink, output: Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])) as Record<typeof ELEMENTS[number], Decimal>, total: new Decimal(0), geometricFour: new Decimal(0) } } }
    const input = { ...zeroFlow(), fire: 100, water: 100 }
    const solve = (f: Flow = input) => R.nodes.must('sigil').solve({ id: 'amp', type: 'sigil', x: 0, y: 0 }, { in: f }, env)
    const result = solve()
    expect(Number(result.out.out.fire)).toBeCloseTo(250)
    expect(Number(result.out.out.water)).toBeCloseTo(200)
    expect(result.info['m.fire']).toBe(4)
    expect(Number(result.info.util)).toBe(1)
    expect(solve(layeredFlow(new Map([[2, input]]))).out.out).toMatchObject(input)
    const attenuated = solve(layeredFlow(new Map([[1, input]])))
    expect(Number(attenuated.out.out.fire)).toBeCloseTo(100 * Math.sqrt(2.5))
    const huge = solve({ ...zeroFlow(), fire: new Decimal('1e800') })
    expect(new Decimal(huge.out.out.fire).isFinite()).toBe(true)
    const followStats = new StatSheet(new Map(R.stats.all().map(s => [s.id, s])), [{ stat: 'amp.follow', op: 'set', value: 1, source: 'test' }])
    const follow = R.nodes.must('sigil').solve({ id: 'amp', type: 'sigil', x: 0, y: 0 }, { in: input }, { ...env, stats: followStats })
    expect(Number(follow.out.out.fire)).toBeCloseTo(400)
    // A branch already at the cap is unchanged even if another branch is fresh.
    const mixed = layeredFlow(new Map([[0, { ...zeroFlow(), fire: 1 }], [2, { ...zeroFlow(), fire: 1000 }]]))
    expect(Number(solve(mixed).out.out.fire)).toBeCloseTo(1004)
  })
})
