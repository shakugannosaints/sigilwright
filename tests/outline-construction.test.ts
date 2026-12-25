import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { runCommand, runCommands } from '../src/core/commands/parse'
import type { CommandEnv } from '../src/core/commands/types'
import { contour, INK_EPS, sameContour } from '../src/core/geometry/contour'
import { straightSpans } from '../src/core/geometry/straight'
import { R } from '../src/core/registry'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, clearGuides, setGuide } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { game } from '../src/ui/runtime'
import { canPlaceInTrial, constructSelection } from '../src/ui/studio/actions'
import { commandAvailable } from '../src/ui/kit/contentVisibility'

const ctx = defaultContext({ wardTier: 6, precision: .03 })
const p = { cx: .17, cy: -.05, R: .43, rot: .37, ax: -.2, ay: -.1, w: .35, h: .64 }
const ids = (doc: SigilDoc) => doc.shapes.map(s => s.id)
const env = (doc: SigilDoc): CommandEnv => ({ doc, selection: ids(doc), unlocked: () => true, num: Number })
function lines(prim: string, split = false, params = p) {
  let d = emptyDoc()
  for (const edge of R.primitives.must(prim).geom(params).curves) {
    if (edge.t !== 'seg') throw new Error(prim)
    const { a, b } = edge, m = { x: a.x + (b.x - a.x) / 3, y: a.y + (b.y - a.y) / 3 }
    for (const [s, t] of split ? [[a, m], [b, m]] : [[b, a]])
      d = addShape(d, 'segment', { x1: s.x, y1: s.y, x2: t.x, y2: t.y }).doc
  }
  return d
}

describe('explicit polygon construction from the entire selection', () => {
  it.each(['tri', 'square', 'pent', 'hex', 'itri'])('constructs a single independent %s from split and reversed segments', prim => {
    const original = lines(prim, true), source = structuredClone(original)
    const result = runCommand('outline', env(original))
    expect(result.ok).toBe(true)
    const doc = result.doc!, shape = doc.shapes.at(-1)!
    expect(result.select).toEqual([shape.id])
    expect(shape.prim).toBe(prim)
    expect(shape.bind).toBeUndefined()
    expect(original).toEqual(source)
    expect(doc.shapes.slice(0, -1)).toEqual(source.shapes)
    const def = R.primitives.must(prim)
    expect(sameContour(contour(def.geom(shape.p).curves), contour(def.geom(p).curves), INK_EPS)).toBe(true)
    expect(analyze(doc, ctx).cores.map(c => c.core.rule)).toEqual(['core.' + prim])
    const again = runCommand('outline', { ...env(doc), selection: ids(original) })
    expect(again.doc).toBeUndefined()
    expect(again.select).toEqual([shape.id])
    expect(again.message?.key).toBe('cmd.msg.outlineExists')
  })

  it('uses explicit references even when another shape is selected, and retains guides', () => {
    const d = lines('tri')
    const doc = addShape(setGuide(d, ids(d), true), 'circle', { cx: 0, cy: 0, r: .8 }).doc
    const result = runCommand('outline #3 #1 #2', { ...env(doc), selection: ['s4'] })
    expect(result.select).toEqual(['s5'])
    expect(clearGuides(result.doc!).shapes.map(s => s.prim)).toEqual(['circle', 'tri'])
    expect(runCommand('outline #1 #2 #3 #99', env(doc)).ok).toBe(false)
    expect(runCommand('outline', env(doc)).ok).toBe(false)
  })

  it('bounds distinct supporting lines without capping collinear subdivisions', () => {
    const d = lines('square'), sides = d.shapes, parts = 512
    d.shapes = sides.flatMap(({ p: { x1, y1, x2, y2 } }, side) => Array.from({ length: parts }, (_, i) => {
      const seq = side * parts + i + 1
      const x = (n: number) => x1 + (x2 - x1) * n / parts, y = (n: number) => y1 + (y2 - y1) * n / parts
      return { id: 's' + seq, seq, prim: 'segment', p: { x1: x(i), y1: y(i), x2: x(i + 1), y2: y(i + 1) } }
    }))
    d.nextSeq = d.shapes.length + 1
    expect(runCommand('outline', env(d)).doc?.shapes.at(-1)?.prim).toBe('square')
    for (const s of d.shapes) s.p = { x1: 0, y1: 0, x2: 1, y2: s.seq / d.nextSeq }
    const rays = d.shapes.map(({ id, prim, p }) => ({ id, prim, geom: R.primitives.must(prim).geom(p) }))
    expect(straightSpans(rays, 6)).toEqual([])
    expect(straightSpans(rays.slice(0, 7))).toHaveLength(7)
    expect(runCommand('outline', env(d)).message?.key).toBe('cmd.msg.outline')
  })

  it('does not guess a subset, complete a gap or snap an almost regular outline', () => {
    const d = lines('square')
    const diagonal = addShape(d, 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
    expect(runCommand('outline', env(diagonal)).message?.key).toBe('cmd.msg.outline')
    expect(runCommand('outline #1 #2 #3', env(d)).ok).toBe(false)
    d.shapes[0].p.x1 += .0001
    expect(runCommand('outline', env(d)).ok).toBe(false)
    d.shapes[1].p.x2 += .0001
    expect(runCommand('outline', env(d)).ok).toBe(false)
    expect(runCommand('outline guide=1', env(lines('tri'))).ok).toBe(false)
  })

  it('accepts primitive size limits despite roundoff, and rejects unsupported sizes', () => {
    for (const radius of [.009, .01, 2, 2.001]) {
      const result = runCommand('outline', env(lines('hex', false, { ...p, R: radius })))
      expect(result.ok).toBe(radius >= .01 && radius <= 2)
    }
  })

  it('uses identical workshop and console permissions and never consumes disallowed trial slots', async () => {
    const doc = lines('pent'), selection = ids(doc)
    const unlock = vi.spyOn(game, 'isUnlocked').mockImplementation((_, id) => id === 'segment')
    try {
      expect(commandAvailable(game, 'cmd.outline')).toBe(true)
      const blocked = runCommand('outline', { ...env(doc), unlocked: (k, id) => game.consoleUnlocked(k, id) })
      expect(blocked.message?.key).toBe('cmd.msg.research')
      expect(constructSelection(doc, selection, 'outline', {}).ids).toEqual([])
      unlock.mockReturnValue(true)
      expect(constructSelection(doc, selection, 'outline', {}, 't.lines').ids).toEqual([])
      expect(constructSelection(doc, selection, 'outline', {}).doc).toEqual(runCommand('outline', env(doc)).doc)
      const full = lines('pent', true)
      expect(constructSelection(full, ids(full), 'outline', {}, 't.ten').ids).toEqual([])
      expect(canPlaceInTrial(setGuide(full, ['s1'], true), 't.ten', 'pent')).toBe(true)
      expect(canPlaceInTrial(full, 't.lines', 'tri', 0)).toBe(true)
      const initial = lines('square', true), command = 'outline #1 #2 #3 #4 #5 #6 #7 #8'
      const submission = await runCommands(`for i=1..1 { circle r=.2; circle r=.3; ${command} }`,
        () => ({ ...env(initial), canPlace: (d, prim, n) => canPlaceInTrial(d, 't.ten', prim, n) }),
        () => { throw new Error('Disallowed trial shape was committed') })
      expect(submission.completed).toBe(0)
      expect(submission.last?.message).toEqual({ key: 'cmd.msg.loopFailed', params: { i: 1, command } })
    } finally { unlock.mockRestore() }
  })
})
