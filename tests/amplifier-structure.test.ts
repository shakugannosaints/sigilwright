import { describe, expect, it } from 'vitest'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { amplifierStructure } from '../src/core/sigil/amplifier-structure'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { Game } from '../src/core/economy/game'
import { serialize, deserialize } from '../src/core/save/save'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

const context = defaultContext({ capacity: 24, precision: .01, symCap: 12, wardTier: 3 })
const circle = (doc: SigilDoc, cx: number, cy: number, r: number) => addShape(doc, 'circle', { cx, cy, r }).doc
function wheel(n = 6, d = .55, r = .275, phase = 0, ports = false, base = emptyDoc()) {
  let doc = base
  for (let i = 0; i < n; i++) {
    const a = phase + i * Math.PI * 2 / n
    doc = circle(doc, d * Math.cos(a), d * Math.sin(a), r)
    if (ports) doc = addShape(doc, 'ray', { x: (d + r) * Math.cos(a), y: (d + r) * Math.sin(a), a }).doc
  }
  return doc
}
const solve = (doc: SigilDoc, ctx = context) => analyze(doc, ctx, { namedFilter: () => false })
const score = (doc: SigilDoc, law: string) => solve(doc).lines.find(l => l.rule === `amp.${law}`)?.value ?? 0

describe('amplifier construction grammar', () => {
  it('retains the old calculation without earned structure rules and never changes generator priority', () => {
    const doc = wheel(), old = solve(doc, { ...context, ruleState: id => id.startsWith('amp.') ? 'unknown' : 'mastered' })
    const next = solve(doc)
    expect(old.kind).toBe('amplifier'); expect(next.kind).toBe('amplifier')
    expect(old.m).toBeCloseTo(1 + .3 * old.weight * old.factors!.amp * old.eta)
    expect(old.T).toBe(2)
    expect(next.m).toBeGreaterThan(old.m); expect(next.T).toBeGreaterThan(old.T)
    const gen = solve(addShape(doc, 'tri', { cx: 0, cy: 0, R: .1, rot: 0 }).doc)
    expect(gen.kind).toBe('generator')
    expect(gen.lines.some(l => l.rule.startsWith('amp.'))).toBe(false)
    expect(gen.T).toBe(0)
    const processing = solve({ ...wheel(6, .5, .35), purpose: 'processing' })
    expect(processing.kind).toBe('processing'); expect(processing.m).toBe(1); expect(processing.T).toBe(0)
  })
  it('proves complete wheels and tangent or lens relations, without rewarding a central circle stack', () => {
    const tangent = wheel(), petals = wheel(6, .52, .38)
    expect(score(tangent, 'wheel')).toBeGreaterThan(0)
    expect(score(tangent, 'tangent')).toBeGreaterThan(0)
    expect(score(tangent, 'petals')).toBe(0)
    expect(score(petals, 'petals')).toBeGreaterThan(0)
    expect(score(petals, 'tangent')).toBe(0)
    expect(score({ ...tangent, shapes: tangent.shapes.slice(1) }, 'wheel')).toBe(0)
    let concentric = emptyDoc()
    for (let i = 0; i < 20; i++) concentric = circle(concentric, 0, 0, .1 + .04 * i)
    expect(solve(concentric).lines.some(l => l.rule.startsWith('amp.'))).toBe(false)
  })
  it('uses exact disk union area and shrinks a miniature motif quadratically', () => {
    const normal = wheel(), small = wheel(6, .055, .0275)
    expect(score(normal, 'wheel')).toBeCloseTo(6 * .275 ** 2, 10)
    expect(score(small, 'wheel') / score(normal, 'wheel')).toBeCloseTo(.01, 9)
    const p = solve(wheel(6, .5, .35))
    const x = .5 / .7, lens = 2 * .35 ** 2 * (Math.acos(x) - x * Math.sqrt(1 - x * x))
    expect(amplifierStructure(p.features).wheels[0].area).toBeCloseTo(6 * (.35 ** 2 - lens / Math.PI), 10)
  })
  it('does not multiply duplicate or guide evidence, and rejects intruding strokes', () => {
    const doc = wheel(), first = doc.shapes[0]
    const duplicate = addShape(doc, 'circle', first.p).doc
    expect(score(duplicate, 'wheel')).toBeCloseTo(score(doc, 'wheel'), 10)
    const guide = addShape(doc, 'circle', { cx: .55, cy: 0, r: .1 }, { guide: true }).doc
    expect(score(guide, 'wheel')).toBeCloseTo(score(doc, 'wheel'), 10)
    expect(score(circle(doc, .55, 0, .1), 'wheel')).toBe(0)
    let filler = doc
    for (let i = 0; i < 12; i++) filler = circle(filler, 0, 0, .025 + .012 * i)
    expect(score(filler, 'wheel')).toBeLessThan(score(doc, 'wheel') * .3)
  })
  it('keeps geometry evidence independent of IDs, drawing order and circular stroke subdivision', () => {
    const doc = wheel()
    const reverse = { ...doc, shapes: [...doc.shapes].reverse().map((s, i) => ({ ...s, id: `other:${i}` })) }
    expect(score(reverse, 'wheel')).toBeCloseTo(score(doc, 'wheel'), 10)
    let arcs = emptyDoc()
    for (const s of doc.shapes) {
      const { cx, cy, r } = s.p
      for (const h of [r, -r]) arcs = addShape(arcs, 'arc', { x1: cx - r, y1: cy, x2: cx + r, y2: cy, h }).doc
    }
    expect(score(arcs, 'wheel')).toBeCloseTo(score(doc, 'wheel'), 9)
  })
  it('requires homologous separated layers and a full outward exit group', () => {
    const inner = wheel(6, .28, .098)
    const paired = wheel(6, .66, .231, Math.PI / 6, false, inner)
    expect(score(paired, 'align')).toBeGreaterThan(0)
    expect(score(wheel(6, .66, .231, Math.PI / 8, false, inner), 'align')).toBe(0)
    const outlets = wheel(6, .55, .275, 0, true)
    expect(score(outlets, 'outlets')).toBeGreaterThan(0)
    expect(score({ ...outlets, shapes: outlets.shapes.slice(0, -1) }, 'outlets')).toBe(0)
    const reversed = { ...outlets, shapes: outlets.shapes.map(s => s.prim === 'ray' ? { ...s, p: { ...s.p, a: s.p.a + Math.PI } } : s) }
    expect(score(reversed, 'outlets')).toBe(0)
  })
  it('settles new throughput with actual overload efficiency and transfers its breakdown through preview', () => {
    const doc = wheel(6, .55, .275, 0, true), low = solve(doc, { ...context, capacity: 4 })
    const s = low.lines.reduce((sum, l) => sum + (l.active ? l.ampThroughputShare ?? 0 : 0), 0)
    expect(low.T).toBeCloseTo(2 * (1 + low.leads * .5) + 2 * 4 * s * low.eta, 10)
    expect(unpackPreview(structuredClone(packPreview(1, low))).factors).toEqual(low.factors)
  })
  it('discovers without granting research, purchases with real payment and preserves it through saving', () => {
    const g = new Game(); g.state.ward = 2; g.state.research.push('r.splitter', 'r.amplifier'); g.invalidate()
    const doc = wheel(), before = g.analyzeDoc(doc)
    g.notice(before)
    expect(g.researchDiscovered('r.amp.wheel')).toBe(true)
    expect(g.hasResearch('r.amp.wheel')).toBe(false)
    const cost = g.researchCost('r.amp.wheel')
    for (const [id, value] of Object.entries(cost)) g.state.res[id] = value
    expect(g.research('r.amp.wheel')).toBe(true)
    for (const id of Object.keys(cost)) expect(g.state.res[id].eq(0)).toBe(true)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.hasResearch('r.amp.wheel')).toBe(true)
    expect(restored.analyzeDoc(doc).m).toBeGreaterThan(before.m)
  })
})
