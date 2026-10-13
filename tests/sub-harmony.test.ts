import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, ELEMENTS, type ElementId, type SubInfo } from '../src/core/sigil/types'
import { importDesignPackage } from '../src/core/save/designPackage'
import { deserialize, serialize } from '../src/core/save/save'
import { PreviewEngine, unpackPreview } from '../src/ui/studio/preview'
import { EXTRA_RATIOS, HARMONIC_RATIOS } from '../src/content/rules/chapter3'

const ctx = defaultContext({ wardTier: 3, precision: .03, capacity: 200 })
const child: SubInfo = { output: { ...Object.fromEntries(ELEMENTS.map(e=>[e,0])) as Record<ElementId,number>, fire:10, earth:5, water:2 }, total: 17, load: 4, sym: 1 }
const embed = (doc = emptyDoc(), did = 1, r = .25, cx = 0) => addShape(doc, 'sub', { did, r, cx, cy: 0, rot: 0 }).doc
const hex = (doc = emptyDoc(), r = .5) => addShape(doc, 'hex', { cx: 0, cy: 0, R: r, rot: Math.PI / 2 }).doc
const harmony = (c: ReturnType<typeof analyze>['cores'][number]) => c.muls.find(m => m.rule === 'st.harmony')?.mul

describe('sub-sigil harmony', () => {
  it('accepts the reported closed boundary despite the stored inner radius roundoff', () => {
    for (const r of [.998, .998 + 1e-12]) {
      const a = analyze(embed(hex(emptyDoc(), .5000000000000001), 1, r), { ...ctx, sub: () => child })
      for (const c of a.cores) expect(harmony(c)).toBeCloseTo(1.3)
    }
  })

  it.each([...HARMONIC_RATIOS, ...EXTRA_RATIOS])('preserves both closed boundaries and rejects real misses for ratio %s', ratio => {
    const extra = EXTRA_RATIOS.includes(ratio)
    const context = { ...ctx, sub: () => child, tune: (key: string, base: number) => key === 'rw.harmony' && extra ? 1 : base }
    for (const sign of [-1, 1]) {
      const at = analyze(embed(hex(emptyDoc(), .4), 1, .4 * (ratio + sign * .004)), context)
      expect(at.cores.every(c => harmony(c) !== undefined)).toBe(true)
      const outside = analyze(embed(hex(emptyDoc(), .4), 1, .4 * (ratio + sign * (.004 + 1e-10))), context)
      expect(outside.lines.some(l => l.rule === 'st.harmony')).toBe(false)
    }
  })

  it('rewards every imported element but counts a multi-element sub as one partner', () => {
    const a = analyze(embed(hex()), { ...ctx, sub: () => child })
    expect(a.cores.filter(c => c.core.kind === 'sub')).toHaveLength(3)
    for (const c of a.cores) expect(harmony(c)).toBeCloseTo(1.3)
    const disabled = analyze(embed(hex()), { ...ctx, sub: () => child,
      ruleState: id => id === 'st.harmony' ? 'unknown' : 'mastered' })
    for (const e of ['fire', 'earth', 'water'] as const) expect(a.output[e]).toBeCloseTo(disabled.output[e] * 1.3)
  })

  it('recognizes distinct concentric sub instances and caps partners per ring', () => {
    const a = analyze(embed(embed(), 2, .5), { ...ctx, sub: () => child })
    expect(a.cores).toHaveLength(6)
    for (const c of a.cores) expect(harmony(c)).toBeCloseTo(1.3)
    let doc = hex()
    for (const [i, ratio] of [2, Math.sqrt(2), Math.sqrt(3), (1 + Math.sqrt(5)) / 2].entries()) doc = embed(doc, i + 1, .5 / ratio)
    const capped = analyze(doc, { ...ctx, sub: () => child })
    expect(harmony(capped.cores.find(c => c.core.kind === 'polygon')!)).toBeCloseTo(1.9)
    expect(analyze(embed(), { ...ctx, sub: () => child }).lines.find(l => l.rule === 'st.harmony')).toBeUndefined()
  })

  it('preserves center, ratio and rewrite requirements for imported cores', () => {
    for (const doc of [embed(hex(), 1, .25, .01), embed(hex(), 1, .5 / 1.3)]) {
      expect(analyze(doc, { ...ctx, sub: () => child }).lines.find(l => l.rule === 'st.harmony')).toBeUndefined()
    }
    const doc = embed(hex(), 1, .5 / 1.5)
    expect(analyze(doc, { ...ctx, sub: () => child }).lines.find(l => l.rule === 'st.harmony')).toBeUndefined()
    const rewritten = analyze(doc, { ...ctx, sub: () => child, tune: (key, base) => key === 'rw.harmony' ? 1 : base })
    for (const c of rewritten.cores) expect(harmony(c)).toBeCloseTo(1.3)
  })

  it('fixes the reported package in game analysis, restored saves, worker preview and nested eligibility', () => {
    const bundle = importDesignPackage(readFileSync(new URL('./fixtures/harmony-sub-code.txt', import.meta.url), 'utf8'))
    const g = new Game()
    g.state.ward = 6
    g.state.research = R.research.all().filter(r => r.branch !== 'deepen').map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    g.invalidate()
    const id = g.importDesignBundle(bundle).roots[0], doc = g.state.designs[id].doc
    const a = g.analysisFor(id)!
    const imported = a.cores.filter(c => c.core.kind === 'sub')
    expect(imported.length).toBeGreaterThan(0)
    const per = g.ctx().tune('st.harmony.per', .3)
    for (const c of imported) expect(harmony(c)).toBeCloseTo(1 + per)
    expect(harmony(a.cores.find(c => c.core.shapeIds.includes('s8'))!)).toBeCloseTo(1 + 2 * per)
    expect(harmony(a.cores.find(c => c.core.shapeIds.includes('s7'))!)).toBeCloseTo(1 + per)
    expect(g.bestNestedP()).toBe(a.total)
    const snapshot = serialize(g.state)
    expect(new Game(deserialize(snapshot)).analysisFor(id)!.output).toEqual(a.output)
    const preview = unpackPreview(structuredClone(new PreviewEngine().compute({ id: 1, snapshot, doc, namedFound: [] })))
    expect(preview.output).toEqual(a.output)
    expect(preview.cores.map(harmony)).toEqual(a.cores.map(harmony))
  })
})
