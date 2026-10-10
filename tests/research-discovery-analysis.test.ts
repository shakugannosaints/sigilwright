import { describe, expect, it } from 'vitest'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { packPreview, unpackPreview } from '../src/ui/studio/preview'

const context = (mastered: string[] = [], wardTier = 1) => defaultContext({
  wardTier, precision: .01, capacity: 100,
  ruleState: id => mastered.includes(id) ? 'mastered' : 'unknown',
})
const observation = (doc: SigilDoc, rule: string, mastered: string[] = [], wardTier = 1) =>
  analyze(doc, context(mastered, wardTier)).observations?.find(o => o.rule === rule)

describe('read-only geometry observations for one-time research', () => {
  it('recognizes a hand-drawn pentagon before its stage without awarding a core, effect or discovery', () => {
    let doc = emptyDoc()
    const vertices = Array.from({ length: 5 }, (_, i) => ({ x: .5 * Math.cos(i * Math.PI * 2 / 5), y: .5 * Math.sin(i * Math.PI * 2 / 5) }))
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i], b = vertices[(i + 1) % vertices.length]
      doc = addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
    }
    const result = analyze(doc, context())
    expect(result.observations?.find(o => o.rule === 'core.pent')?.highlight.sort()).toEqual(doc.shapes.map(s => s.id).sort())
    expect(result.cores).toEqual([])
    expect(result.total).toBe(0)
    expect(result.kind).toBe('amplifier')
    expect(result.lines.some(l => l.rule === 'core.pent')).toBe(false)
    expect(result.unknown).not.toContain('core.pent')
    expect(result.pending).not.toContain('core.pent')
    expect(result.features.applied.has('core.pent')).toBe(false)
  })

  it('records in-stage geometry before research while preserving inactive production lines', () => {
    const { doc, id } = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .4, rot: 0 })
    const result = analyze(doc, context())
    expect(result.observations?.find(o => o.rule === 'core.square')?.highlight).toEqual([id])
    expect(result.pending).toContain('core.square')
    expect(result.lines.find(l => l.rule === 'core.square')?.active).toBe(false)
    expect(result.output.earth).toBe(0)
    expect(result.cores).toEqual([])
    expect(observation(doc, 'core.square', ['core.square'])).toBeUndefined()
  })

  it('uses only earned current-layer cores instead of feeding future observed cores into another rule', () => {
    let doc = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .9, rot: 0, n: 4 }).doc
    doc = addShape(doc, 'square', { cx: .5, cy: 0, R: .06, rot: 0 }).doc
    const unearned = analyze(doc, context())
    expect(unearned.observations?.some(o => o.rule === 'core.square')).toBe(true)
    expect(unearned.observations?.some(o => o.rule === 'st.petal')).toBe(false)
    const earned = analyze(doc, context(['core.square']))
    expect(earned.observations?.some(o => o.rule === 'st.petal')).toBe(true)
    expect(earned.lines.some(l => l.rule === 'st.petal')).toBe(false)
    expect(earned.cores.every(c => c.muls.every(m => m.rule !== 'st.petal'))).toBe(true)
    expect(earned.unknown).not.toContain('st.petal')
  })

  it('does not observe guides or shapes rejected by the actual precision limit', () => {
    const guide = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .4, rot: 0 }, { guide: true }).doc
    const tooSmall = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .001, rot: 0 }).doc
    expect(observation(guide, 'core.pent')).toBeUndefined()
    expect(observation(tooSmall, 'core.pent')).toBeUndefined()
  })

  it('does not create research observations for unrelated exploration laws', () => {
    let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .25 }).doc
    const result = analyze(doc, context(['core.tri']))
    expect(result.unknown).toContain('st.incircle')
    expect(result.observations?.some(o => o.rule === 'st.incircle')).toBe(false)
  })

  it('separates a legacy mastered rule from its first paid research without changing settled effects', () => {
    const doc = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .4, rot: 0 }).doc
    const legacy = context(['core.pent'])
    legacy.researchPending = id => id === 'r.pent'
    const unpaid = analyze(doc, legacy)
    const paid = analyze(doc, { ...legacy, researchPending: () => false })
    expect(unpaid.observations?.some(o => o.rule === 'core.pent')).toBe(true)
    expect(paid.observations?.some(o => o.rule === 'core.pent')).toBe(false)
    for (const key of ['kind', 'output', 'total', 'm', 'T', 'load', 'eta', 'cores', 'lines', 'unknown', 'pending'] as const)
      expect(unpaid[key]).toEqual(paid[key])
    expect(unpaid.output.aether).toBe(0)
    expect(unpaid.lines.some(l => l.rule === 'core.pent')).toBe(false)
  })

  it('preserves observation highlights through the worker structured-clone and preview round trip', () => {
    const { doc, id } = addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .4, rot: 0 })
    const analysis = analyze(doc, context())
    const decoded = unpackPreview(structuredClone(packPreview(7, analysis)))
    expect(decoded.observations).toEqual(analysis.observations)
    expect(decoded.observations?.find(o => o.rule === 'core.pent')?.highlight).toEqual([id])
    expect(decoded.output).toEqual(analysis.output)
    expect(decoded.features.ctx).toBeUndefined()
  })
})
