/** Reproducible legal coordinate families admitted after the independent manual audit. */
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { ROSE_PETALS } from '../../src/content/primitives/curves'
import { addShape } from '../../src/core/sigil/ops'
import type { SimOpts } from './sim'
import type { Game } from '../../src/core/economy/game'
const P = Math.PI, PHI = (1 + Math.sqrt(5)) / 2
const put = (d: SigilDoc, prim: string, p: Record<string, number>) => addShape(d, prim, p).doc
const circle = (d: SigilDoc, r: number, cx = 0, cy = 0) => put(d, 'circle', { cx, cy, r })
const poly = (d: SigilDoc, prim: string, r: number, rot = P / 2, cx = 0, cy = 0) => put(d, prim, { cx, cy, R: r, rot })

/** Shared incircle/circumcircle at dyadic radii, with real, distinct triangle pairs. */
export function fireStack(depth: number, q = .5, copies = 1, outer = .94, minimum = .025) {
  let d = emptyDoc(); const rings = new Set<number>()
  for (let j = 0; j < depth; j++) {
    const r = outer * q ** j
    if (r < minimum) break
    for (let k = 0; k < 2 * copies; k++) d = poly(d, 'tri', r, P / 2 + k * P / (3 * copies))
    for (const radius of [r, r / 2]) {
      const key = Math.round(radius * 1e9)
      if (radius >= .01 && !rings.has(key)) { d = circle(d, radius); rings.add(key) }
    }
  }
  return d
}

/** The star's inner pentagon is rotated 36 degrees and has radius R / phi^2. */
export function goldenStack(depth: number, ratio = 1 / PHI, inner = true, leads = 0, minimum = .035) {
  let d = emptyDoc(); const rings = new Set<number>()
  for (let j = 0; j < depth; j++) {
    const r = .94 * ratio ** j
    if (r < minimum) break
    d = poly(d, 'pent', r)
    d = put(d, 'star', { cx: 0, cy: 0, R: r, rot: P / 2, n: 5, k: 2 })
    const rs = [r, r * Math.cos(P / 5)]
    if (inner && r / PHI ** 2 >= minimum) {
      d = poly(d, 'pent', r / PHI ** 2, P / 2 + P / 5)
      rs.push(r / PHI ** 2, r / PHI ** 2 * Math.cos(P / 5))
    }
    for (const cr of rs) {
      const key = Math.round(cr * 1e9)
      if (!rings.has(key)) { d = circle(d, cr); rings.add(key) }
    }
  }
  return addLeads(d, leads)
}

function addLeads(d: SigilDoc, n: number) {
  for (let i = 0; i < n; i++) d = put(d, 'ray', { x: 0, y: 0, a: P / 2 + i * 2 * P / n })
  return d
}

export function roseChambers(n: number, pent = false) {
  let d = put(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .98, n, rot: P / 2 })
  for (let i = 0; i < n; i++) {
    const a = P / 2 + i * 2 * P / n, x = .67 * Math.cos(a), y = .67 * Math.sin(a)
    const r = .30 / n, sides = pent ? 5 : 3
    d = poly(d, pent ? 'pent' : 'tri', r, a, x, y)
    d = circle(d, r, x, y); d = circle(d, r * Math.cos(P / sides), x, y)
    if (pent) d = put(d, 'star', { cx: x, cy: y, R: r, rot: a, n: 5, k: 2 })
  }
  return addLeads(d, n * 2)
}

/** Equal circles form an actual lens; the enclosed cores carry the vesica multiplier. */
export function lensStack() {
  let d = fireStack(5, 1 / Math.SQRT2, 1, .30)
  d = circle(d, .64, -.32); d = circle(d, .64, .32)
  return addLeads(d, 12)
}

/** Rational line lattice: distinct bases are spaced by half the apex spacing.
 * Opposite slopes meet at y=(A+D)/2; other triangle bases pass through those points. */
export function latticeTriangles(down = 5) {
  let d = emptyDoc()
  for (const [direction, count] of [[1, 4], [-1, down]]) for (let j = 0; j < count; j++) {
    const apex = direction * (.4 + .1 * j), base = direction * (-.2 + .05 * j), h = Math.abs(apex - base)
    d = put(d, 'itri', { ax: 0, ay: apex, rot: -direction * P / 2, h, w: .75 * h })
  }
  return addLeads(d, 24)
}

export function circleAmp(n: number, leads = 0, text = '') {
  let d = emptyDoc()
  for (let i = 0; i < n; i++) d = circle(d, .10 + .88 * i / Math.max(1, n - 1))
  d = addLeads(d, leads)
  if (text) d.ins = { text: text.slice(0, 72) }
  return d
}


export const GROWTH_BUILDERS: NonNullable<SimOpts['builders']> = [
  ...[1, 2, 3, 4, 5, 7].flatMap(depth => [1, 2].map(copies => ({
    id: `GROW-H-${depth}-${copies}`, needs: [],
    build: () => fireStack(depth, depth < 7 ? .5 : 1 / Math.SQRT2, copies),
  }))),
  ...[2, 3, 5, 7].map(depth => ({ id: `GROW-P-${depth}`, tier: 3, needs: ['r.pent', 'r.star'], build: () => goldenStack(depth) })),
  ...[3, 6, 12].flatMap(n => [false, true].map(pent => ({
    id: `GROW-ROSE-${n}-${pent}`, tier: 4, needs: ['r.rose', 'r.ray', ...(pent ? ['r.pent', 'r.star'] : [])],
    build: () => roseChambers(n, pent),
  }))),
]

/** Search the current drawing budget, rather than a fixed late-game catalogue. */
export function budgetGrowthSearch() {
  let key = '', rows: NonNullable<SimOpts['builders']> = []
  return (g: Game) => {
    const ctx = g.ctx(), next = JSON.stringify([ctx.capacity, ctx.precision, ctx.wardTier, ctx.symCap,
      g.hasResearch('r.pent'), g.hasResearch('r.star'), g.hasResearch('r.rose')])
    if (next === key) return rows
    key = next; rows = []
    for (const ratio of [.5, 1 / PHI, 1 / Math.SQRT2, .8]) {
      const minimum = Math.max(.01, ctx.precision)
      const maximum = Math.floor(Math.log(minimum / .94) / Math.log(ratio)) + 1
      for (let depth = 1; depth <= maximum; depth++) {
        const copies = Math.max(1, Math.floor((ctx.capacity - depth - 1) / (depth * 6)))
        for (const count of new Set([1, 2, copies])) {
          const doc = fireStack(depth, ratio, count, .94, minimum)
          rows.push({ id: `BUDGET-H-${ratio}-${depth}-${count}`, needs: [], build: () => doc })
        }
        if (g.hasResearch('r.pent') && g.hasResearch('r.star')) {
          const doc = goldenStack(depth, ratio, true, 0, minimum)
          rows.push({ id: `BUDGET-P-${ratio}-${depth}`, needs: ['r.pent', 'r.star'], tier: 3, build: () => doc })
        }
      }
    }
    if (g.hasResearch('r.rose')) for (const n of ROSE_PETALS)
      for (const pent of [false, true]) {
        const doc = roseChambers(n, pent)
        rows.push({ id: `BUDGET-R-${n}-${pent}`, needs: ['r.rose', 'r.ray', ...(pent ? ['r.pent', 'r.star'] : [])], tier: 4, build: () => doc })
      }
    return rows
  }
}

/** Root methods remain distinct; their quality never includes economic multipliers. */
export function growthPortfolio(g: Game) {
  const child = g.createDesign('growth portfolio child', fireStack(5))
  let nest = circle(fireStack(1, .5, 1, .18), .82)
  nest = put(nest, 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: .82, rot: 0 })
  return [fireStack(5, .5, 2), goldenStack(7), lensStack(), addLeads(nest, 12), roseChambers(12), latticeTriangles(4), latticeTriangles(5)]
}
