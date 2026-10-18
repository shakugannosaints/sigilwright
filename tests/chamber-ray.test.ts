import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { importDesignPackage } from '../src/core/save/designPackage'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

const context = (precision = .02) => defaultContext({ wardTier: 6, capacity: 10000, precision, symCap: 128, junctionCap: 10000 })
const bundle = importDesignPackage(readFileSync(new URL('./fixtures/chamber-ray-player-code.txt', import.meta.url), 'utf8').trim())
const player = bundle.designs.find(d => d.id === bundle.roots[0])!.doc
const chambers = (a: ReturnType<typeof analyze>) => a.cores.filter(c => c.muls.some(m => m.rule === 'st.chamber')).map(c => c.core.id).sort()
const extraRay = { x: -.8226025947684573, y: -.34073315119639375, a: Math.PI / 8 }

describe('rays and chamber single-center occupancy', () => {
  it('keeps a chamber when a ray merely crosses its circle and square', () => {
    let doc = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .3, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .3 }).doc
    const before = analyze(doc, context())
    const after = analyze(addShape(doc, 'ray', { x: -.8, y: 0, a: 0 }).doc, context())
    expect(after.cores).toHaveLength(1)
    expect(chambers(after)).toEqual(chambers(before))
    expect(chambers(after)).toHaveLength(1)
  })

  it('loses the chamber when a crossing ray closes a second equilateral core', () => {
    let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .5 }).doc
    expect(chambers(analyze(doc, context()))).toHaveLength(1)
    const after = analyze(addShape(doc, 'ray', { x: -.8, y: 0, a: 0 }).doc, context())
    expect(after.cores).toHaveLength(2)
    expect(after.cores.some(c => c.core.kind === 'derived' && c.core.element === 'fire')).toBe(true)
    expect(chambers(after)).toHaveLength(0)
  })

  it.each([[.02, 32], [.03, 24]])('preserves the supplied design chambers without radial ink at precision %s', (precision, count) => {
    const ctx = context(precision)
    const original = chambers(analyze(player, ctx))
    expect(original).toHaveLength(count)
    for (const removed of [['ray'], ['segment'], ['ray', 'segment']]) {
      const doc = { ...player, shapes: player.shapes.filter(s => !removed.includes(s.prim)) }
      expect(chambers(analyze(doc, ctx))).toEqual(original)
    }
  })

  it('reproduces two lost chambers through new large interstice centers in the supplied design', () => {
    const before = chambers(analyze(player, context()))
    const doc = addShape(player, 'ray', extraRay).doc
    const after = analyze(doc, context())
    expect(chambers(after)).toHaveLength(30)
    expect(before.filter(id => !chambers(after).includes(id))).toEqual(['core:s46', 'core:s50'])
    for (const [roomId, x, y] of [['s39', .12756114412169636, -.3079598441704287], ['s43', -.1275611441216966, .30795984417042915]] as const) {
      const room = after.features.circles.find(c => c.id === roomId)!
      const intruder = after.cores.find(c => c.core.kind === 'derived'
        && Math.hypot(c.core.center.x - x, c.core.center.y - y) < 1e-8)!.core
      expect(intruder.element).toBe('fire')
      expect(Math.hypot(x - room.c.x, y - room.c.y)).toBeLessThan(room.r - after.features.tol)
      // Occupancy follows the center even though this large triangle has no vertex in the small room.
      expect(intruder.vertices.every(v => Math.hypot(v.x - room.c.x, v.y - room.c.y) > room.r)).toBe(true)
    }
  })

  it('keeps the same crossing ray harmless when the interstice rule is not mastered', () => {
    const ctx = { ...context(), ruleState: (id: string) => id === 'core.interstice' ? 'unknown' as const : 'mastered' as const }
    const doc = addShape(player, 'ray', extraRay).doc
    expect(chambers(analyze(doc, ctx))).toEqual(chambers(analyze(player, ctx)))
    expect(chambers(analyze(doc, ctx))).toHaveLength(32)
  })
})
