import '../../src/content'
import { R } from '../../src/core/registry'
import { TAU, add, dist, lerp, polar } from '../../src/core/math/vec'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type Params, type ShapeDef, type SigilDoc } from '../../src/core/sigil/types'
import { xfRotate, xfScale, xfTranslate } from '../../src/core/sigil/xf'

export interface NamedAttack {
  key: string
  id: string
  expected: boolean
  reason: string
  doc: SigilDoc
}

const draw = (d: SigilDoc, prim: string, p: Params) => addShape(d, prim, p).doc
const append = (d: SigilDoc, shapes: ShapeDef[]) => shapes.reduce((d, s) => addShape(d, s.prim, s.p, { guide: s.guide }).doc, d)
const line = (d: SigilDoc, a: { x: number; y: number }, b: { x: number; y: number }) =>
  draw(d, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y })

/** Duplicate a neighbouring sector with distinct strokes, leaving the last sector empty. */
export const missingSector = (n: number, rotation = 0, delta = .009) =>
  [0, TAU / n - delta, TAU / n + delta, ...Array.from({ length: n - 3 }, (_, i) => (i + 2) * TAU / n)].map(a => a + rotation)

export function gappedGauss(gap: number): SigilDoc {
  const vs = Array.from({ length: 17 }, (_, i) => add({ x: .13, y: -.08 }, polar(.55, .23 + TAU * i / 17)))
  return vs.reduce((d, a, i) => {
    const b = vs[(i + 1) % 17], half = gap / (2 * dist(a, b))
    return line(line(d, a, lerp(a, b, .5 - half)), lerp(a, b, .5 + half), b)
  }, emptyDoc())
}

export function doubledTrefoil(): SigilDoc {
  const source = R.named.must('named.trefoil').sample!()
  const copies = [-.38, .38].flatMap(x => source.shapes.map(s => {
    const def = R.primitives.must(s.prim)
    return { ...s, p: def.transform(def.transform(s.p, xfScale(.35)), xfTranslate({ x, y: 0 })) }
  }))
  return append(emptyDoc(), copies)
}

export function withDirectionalNoise(id: string): SigilDoc {
  const doc = R.named.must(id).sample!(), first = doc.shapes[0]
  const p = id === 'named.flower' ? { cx: .3 * Math.cos(.137), cy: .3 * Math.sin(.137), r: .3 }
    : R.primitives.must(first.prim).transform(first.p, xfRotate(.137))
  return append(draw(emptyDoc(), first.prim, p), doc.shapes)
}

/** Real editable finite geometry; the expected result follows the missing or intact witnesses. */
export function namedAttacks(): NamedAttack[] {
  const eight = missingSector(8), six = missingSector(6)
  const bad = (key: string, doc: SigilDoc, reason = 'One angular slot is absent; two distinct strokes occupy its neighbour.'): NamedAttack =>
    ({ key: `missing-${key}`, id: `named.c.${key}`, expected: false, reason, doc })
  const attacks = [
    bad('sun', eight.reduce((d, a) => draw(d, 'ray', { x: 0, y: 0, a }), emptyDoc())),
    bad('wheel', eight.reduce((d, a) => line(d, { x: 0, y: 0 }, polar(.7, a)), draw(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .7 }))),
    bad('beads', eight.reduce((d, a) => { const c = polar(.6, a); return draw(d, 'circle', { cx: c.x, cy: c.y, r: .12 }) }, emptyDoc())),
    bad('triskele', missingSector(3).reduce((d, rot) => draw(d, 'spiral', { cx: 0, cy: 0, R: .8, rot, q: 6, w: 1 }), emptyDoc())),
    bad('twelve', [0, Math.PI / 6, Math.PI / 3 - .009, Math.PI / 3 + .009].reduce((d, rot) => draw(d, 'tri', { cx: 0, cy: 0, R: .7, rot }), emptyDoc()),
      'Four triangles duplicate three vertex slots and leave three of the twelve slots absent.'),
    bad('hive', six.reduce((d, a) => {
      const c = polar(.25 * Math.sqrt(3), a + Math.PI / 6)
      return draw(d, 'hex', { cx: c.x, cy: c.y, R: .25, rot: 0 })
    }, draw(emptyDoc(), 'hex', { cx: 0, cy: 0, R: .25, rot: 0 }))),
    bad('web', six.reduce((d, a) => line(d, { x: 0, y: 0 }, polar(.8, a)),
      [.3, .55, .8].reduce((d, R) => draw(d, 'hex', { cx: 0, cy: 0, R, rot: 0 }), emptyDoc()))),
    bad('rhomb', draw(draw(emptyDoc(), 'itri', { ax: 0, ay: .6, rot: -Math.PI / 2, h: .6, w: .4 }),
      'itri', { ax: 0, ay: -.3, rot: Math.PI / 2, h: .3, w: .4 }), 'Unequal triangle heights make a kite, not a rhombus.'),
    { key: 'gapped-gauss', id: 'named.gauss', expected: false, reason: 'Every side has a .0005 gap, above INK_EPS and below relation tolerance.', doc: gappedGauss(.0005) },
  ]
  for (const id of ['named.flower', 'named.c.twelve', 'named.c.solar', 'named.c.eight', 'named.c.beads', 'named.c.lotus', 'named.c.sun', 'named.c.triskele'])
    attacks.push({ key: `extra-${id}`, id, expected: true, reason: 'The complete original sample remains after a finite extra stroke is prepended.', doc: withDirectionalNoise(id) })
  attacks.push({ key: 'two-trefoils', id: 'named.trefoil', expected: true, reason: 'Two disjoint complete three-petal constructions still contain a trefoil.', doc: doubledTrefoil() })
  return attacks
}
