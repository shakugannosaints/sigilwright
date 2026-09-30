import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'

/** A searched Sri Yantra (tools/yantra/search.py): nine triangles (base y, apex y, half-width) on x = 0. */
export const YANTRA: [number, number, number][] = [
  [0.3209293942364038, -0.998, 0.9452089158681748],
  [-0.2189420804140838, 0.998, 0.9737863812046864],
  [0.054966605124933454, 0.998, 0.7546070529815934],
  [-0.2189420804140838, 0.998, 0.5583107744722329],
  [0.054966605124933454, 0.5070087013858133, 0.7546070529815935],
  [0.3209293942364038, -0.21894208041408375, 0.9452089158681748],
  [0.3209293942364038, -0.998, 0.565530716898848],
  [0.3209293942364038, -0.998, 0.7593831040661209],
  [0.3209293942364038, -0.998, 0.7219167710912994],
]

/** The axis point enclosed by the most triangles (the bindu). */
export function binduY(): number {
  const inside = (y: number) => YANTRA.filter(([B, A]) => (y - B) * (y - A) < 0).length
  let cy = 0
  for (let y = -0.95; y <= 0.95; y += 0.01) if (inside(y) > inside(cy)) cy = y
  return cy
}

export function yantraDoc(sub?: { did: number; r: number }): SigilDoc {
  let d = emptyDoc()
  for (const [B, A, W] of YANTRA) d = addShape(d, 'itri', { ax: 0, ay: A, rot: B > A ? Math.PI / 2 : -Math.PI / 2, h: Math.abs(B - A), w: W }).doc
  if (sub) d = addShape(d, 'sub', { did: sub.did, cx: 0, cy: binduY(), r: sub.r, rot: 0 }).doc
  return d
}
