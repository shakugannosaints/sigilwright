import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../core/sigil/types'

/** Nine triangles (4 up, 5 down) on x = 0, with 21 independent three-line witnesses.
 * Searched by tools/yantra/search.py; shared sides do not create extra witnesses. */
export const YANTRA: [number, number, number][] = [
  [0.44173485505167476, -0.998, 0.8953513589884238],
  [-0.34592805521540176, 0.998, 0.9363845186821239],
  [0.056661448616295795, -0.998, 0.6558794891837274],
  [-0.34592805521540176, 0.998, 0.40551459865862566],
  [0.44173485505167476, -0.34592805521540176, 0.5557177469544644],
  [0.056661448616295795, 0.998, 0.9404122182505738],
  [0.44173485505167476, -0.3459280552154023, 0.16784651241271092],
  [0.23220117257976708, 0.44173485505167476, 0.8232916455501222],
  [0.4012142969383766, -0.998, 0.26281688757913446],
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
