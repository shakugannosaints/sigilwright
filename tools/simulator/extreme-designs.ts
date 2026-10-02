/** Parameter sweep for dense, nonduplicate, concentric constructions. */
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import type { SimOpts } from './sim'

export function layeredHexagram(depth: number, ratio = 0.5, copies = 1, leads = 0) {
  let d = emptyDoc()
  const radii = new Set<number>()
  for (let j = 0; j < depth; j++) {
    const r = ratio ** j
    if (r < 0.01) break
    for (let i = 0; i < copies * 2; i++)
      d = addShape(d, 'tri', { cx: 0, cy: 0, R: r, rot: Math.PI / 2 + i * Math.PI / (3 * copies) }).doc
    for (const cr of [r, r / 2]) {
      const k = Math.round(cr * 1e10)
      if (!radii.has(k) && cr >= 0.01 && cr < 1 - 1e-8) { radii.add(k); d = addShape(d, 'circle', { cx: 0, cy: 0, r: cr }).doc }
    }
  }
  for (let i = 0; i < leads; i++) d = addShape(d, 'ray', { x: 0, y: 0, a: i * 2 * Math.PI / leads }).doc
  return d
}

export function layeredPentad(depth: number) {
  let d = emptyDoc()
  const phi = (1 + Math.sqrt(5)) / 2
  for (let j = 0; j < depth; j++) {
    const r = phi ** -j
    if (r * Math.cos(Math.PI / 5) < 0.01) break
    d = addShape(d, 'pent', { cx: 0, cy: 0, R: r, rot: Math.PI / 2 }).doc
    d = addShape(d, 'star', { cx: 0, cy: 0, R: r, rot: Math.PI / 2, n: 5, k: 2 }).doc
    if (j > 0) d = addShape(d, 'circle', { cx: 0, cy: 0, r }).doc
    d = addShape(d, 'circle', { cx: 0, cy: 0, r: r * Math.cos(Math.PI / 5) }).doc
  }
  return d
}

export const EXTREME_BUILDERS: NonNullable<SimOpts['builders']> = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12].flatMap(depth => [
  ...[1, 2, 3].flatMap(copies => [0.5, 1 / Math.SQRT2].map(ratio => ({
    id: `OPT-H-${depth}-${copies}-${ratio}`, needs: [], build: () => layeredHexagram(depth, ratio, copies),
  }))),
  ...[0, 12].map(leads => ({ id: `OPT-L-${depth}-${leads}`, needs: leads ? ['r.ray'] : [], build: () => layeredHexagram(depth, 0.5, 1, leads) })),
  { id: `OPT-P-${depth}`, tier: 3, needs: ['r.pent', 'r.star'], build: () => layeredPentad(depth) },
])
