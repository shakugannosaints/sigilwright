import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { paintInterval } from '../../src/core/ink/pigment'
import { shapePaths } from '../../src/core/ink/paths'
import type { InkId } from '../../src/core/ink/types'

export function route(doc: SigilDoc, points: [number, number][]): SigilDoc {
  for (let i = 1; i < points.length; i++) doc = addShape(doc, 'segment', {
    x1: points[i - 1][0], y1: points[i - 1][1], x2: points[i][0], y2: points[i][1],
  }).doc
  return doc
}
export function coat(doc: SigilDoc, amount: number, color: InkId = 'fire'): SigilDoc {
  const lengths = doc.shapes.map(s => shapePaths(s)[0]?.total ?? 0), total = lengths.reduce((a, b) => a + b, 0)
  return { ...doc, shapes: doc.shapes.map((s, i) => paintInterval(s, 0, Math.min(1, amount * .1 / total), { [color]: amount * lengths[i] / total })) }
}
const circle = (doc: SigilDoc, r: number, cx = 0, cy = 0) => addShape(doc, 'circle', { cx, cy, r }).doc
export function processingExamples(amount = 100): Record<string, SigilDoc> {
  const direct = circle(emptyDoc(), .82), ring = circle(circle(emptyDoc(), .88), .54)
  let petals = circle(circle(emptyDoc(), .91), .3)
  for (let i = 0; i < 6; i++) petals = circle(petals, .28, .56 * Math.cos(i * Math.PI / 3), .56 * Math.sin(i * Math.PI / 3))
  const cut = route(ring, [[-.88, 0], [.88, 0]])
  const concentrated = { ...petals, shapes: petals.shapes.map((s, i) => i === 0 ? paintInterval(s, 0, 1, { fire: amount }) : s) }
  let mixer = circle(emptyDoc(), .86)
  mixer = route(mixer, [[0, -.86], [0, .86]])
  // Two geometric half-domains: native ingredients on their outer rims, actual
  // mixed pigment on the one common boundary. The edge has only one color.
  const rim = paintInterval(paintInterval(paintInterval(mixer.shapes[0], 0, .25, { fire: amount * .25 }), .25, .75, { water: amount * .5 }), .75, 1, { fire: amount * .25 })
  mixer = { ...mixer, shapes: [rim, paintInterval(mixer.shapes[1], 0, 1, { steam: amount * .2 })] }
  const separate = coat({ ...mixer, shapes: mixer.shapes.map(s => { const copy = { ...s }; delete copy.ink; return copy }) }, amount * 1.2, 'steam')
  let closed = emptyDoc()
  const radius = .36, centerRadius = radius / Math.sin(Math.PI / 3)
  for (let i = 0; i < 3; i++) closed = circle(closed, radius, centerRadius * Math.cos(i * Math.PI * 2 / 3 + Math.PI / 2), centerRadius * Math.sin(i * Math.PI * 2 / 3 + Math.PI / 2))
  let generator = circle(emptyDoc(), .9)
  for (let i = 0; i < 3; i++) generator = addShape(generator, 'tri', { cx: .48 * Math.cos(i * Math.PI * 2 / 3), cy: .48 * Math.sin(i * Math.PI * 2 / 3), R: .25, rot: i * Math.PI * 2 / 3 }).doc
  return { direct: coat(direct, amount), winding: coat(ring, amount), parallel: coat(petals, amount), concentrated,
    shortcut: coat(cut, amount), mixer, separate, unpainted: direct, closed: coat(closed, amount, 'wind'), generator: coat(generator, amount) }
}
