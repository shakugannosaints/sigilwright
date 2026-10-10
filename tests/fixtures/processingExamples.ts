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
  return { ...doc, shapes: doc.shapes.map((s, i) => paintInterval(s, 0, 1, { [color]: amount * lengths[i] / total })) }
}
export function processingExamples(amount = 100): Record<string, SigilDoc> {
  const direct = route(emptyDoc(), [[-.85, 0], [.85, 0]])
  const winding = route(emptyDoc(), [[-.85, 0], [-.7, .4], [.6, .4], [.6, .2], [-.6, .2], [-.6, -.2], [.6, -.2], [.6, -.4], [-.7, -.4], [.85, 0]])
  let parallel = emptyDoc()
  for (const y of [-.42, -.16, .16, .42]) parallel = route(parallel, [[-.85, 0], [-.55, y], [.55, y], [.85, 0]])
  const balanced = coat(parallel, amount)
  const concentrated = { ...parallel, shapes: parallel.shapes.map((s, i) => i < 3 ? paintInterval(s, 0, 1, { fire: amount / 3 }) : s) }
  let shortcut = route(parallel, [[-.85, 0], [.85, 0]])
  shortcut = { ...shortcut, shapes: shortcut.shapes.map((s, i) => i < balanced.shapes.length ? balanced.shapes[i] : s) }
  let mixer = emptyDoc()
  mixer = route(mixer, [[-.85, -.35], [-.55, -.55], [-.15, -.55], [0, 0]])
  mixer = route(mixer, [[-.85, .35], [-.55, .55], [-.15, .55], [0, 0]])
  mixer = route(mixer, [[0, 0], [.3, -.3], [.6, -.3], [.85, 0]])
  mixer = route(mixer, [[0, 0], [.3, .3], [.6, .3], [.85, 0]])
  mixer = { ...mixer, shapes: mixer.shapes.map((s, i) => paintInterval(s, 0, 1, { [i < 3 ? 'fire' : i < 6 ? 'water' : 'steam']: amount / mixer.shapes.length })) }
  const separate = route(route(emptyDoc(), [[-.85, -.35], [.85, 0]]), [[-.85, .35], [.85, 0]])
  return { direct: coat(direct, amount), winding: coat(winding, amount), parallel: balanced, concentrated, shortcut,
    mixer, separate: coat(separate, amount, 'steam'), unpainted: direct }
}
