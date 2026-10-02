import { describe, expect, it } from 'vitest'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { thumbAnalysisKey } from '../src/ui/sigil/bitmap'

const triangle = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: Math.PI / 2 }).doc
describe('thumbnail visual cache keys', () => {
  it('reuses pixels across equivalent recalculations and production upgrades', () => {
    const a = analyze(triangle, defaultContext())
    const b = analyze(triangle, defaultContext({ tune: (key, fallback) => key === 'core.tri.base' ? 2 : fallback }))
    expect(a).not.toBe(b)
    expect(a.total).not.toBe(b.total)
    expect(thumbAnalysisKey(a)).toBe(thumbAnalysisKey(b))
    expect(thumbAnalysisKey(a)).toBe(thumbAnalysisKey(analyze(triangle, defaultContext())))
  })
  it('invalidates pixels when precision changes shape activation and core fills', () => {
    const active = analyze(triangle, defaultContext())
    const inactive = analyze(triangle, defaultContext({ precision: 0.9 }))
    expect(thumbAnalysisKey(active)).not.toBe(thumbAnalysisKey(inactive))
  })
  it('invalidates pixels when counted inscription glyphs change', () => {
    const doc = { ...triangle, ins: { text: 'ABCABC' } }
    const context = defaultContext({ ins: { slots: 6, cap: 3, a: 0.1, p: 1, capRatio: 1 } })
    const a = analyze(doc, context)
    const b = analyze(doc, { ...context, ins: { ...context.ins!, slots: 3 } })
    expect(a.ins?.counted).not.toBe(b.ins?.counted)
    expect(thumbAnalysisKey(a)).not.toBe(thumbAnalysisKey(b))
  })
})
