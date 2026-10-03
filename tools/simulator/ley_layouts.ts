import { chord, lineCross, type LeyLine, type LeyVec } from '../../src/core/ley/ley'

/** A ley layout: preferred node places (best first) and the lines through them. */
export interface LeyLayout { id: string; pts: LeyVec[]; lines: LeyLine[] }

/** Twenty-five distinct support sites; the first four lines share the production centre. */
export function concentratedGrid(): LeyLayout {
  const pts = Array.from({ length: 25 }, (_, i) => ({ x: -.6 + Math.floor(i / 5) * .3, y: -.6 + i % 5 * .3 }))
  const lines = [L('gc-h', { x: -.6, y: 0 }, { x: .6, y: 0 }), L('gc-v', { x: 0, y: -.6 }, { x: 0, y: .6 }),
    L('gc-d1', { x: -.6, y: -.6 }, { x: .6, y: .6 }), L('gc-d2', { x: -.6, y: .6 }, { x: .6, y: -.6 })]
  for (const t of [-.6, -.3, .3, .6]) {
    lines.push(L(`gc-h${t}`, { x: -.6, y: t }, { x: .6, y: t }), L(`gc-v${t}`, { x: t, y: -.6 }, { x: t, y: .6 }))
  }
  return { id: 'concentrated-grid', pts, lines }
}

const L = (id: string, a: LeyVec, b: LeyVec): LeyLine => ({ id, a: { ...a }, b: { ...b } })
const X = (a: LeyVec, b: LeyVec, c: LeyVec, d: LeyVec) => lineCross(L('', a, b), L('', c, d))!
const fit = (pts: LeyVec[], r = 0.9) => {
  const s = r / Math.max(...pts.map(p => Math.hypot(p.x, p.y)))
  return pts.map(p => ({ x: p.x * s, y: p.y * s }))
}

export function quadLayout(): LeyLayout {
  // Tangents to a small circle at 0°, 50°, 100°, 150°: every crossing lands inside the disk.
  const lines = [0, 50, 100, 150].map((deg, i) => {
    const a = (deg * Math.PI) / 180, r = 0.2
    const p = { x: r * Math.cos(a), y: r * Math.sin(a) }
    return L(`q${i}`, p, { x: p.x - Math.sin(a), y: p.y + Math.cos(a) })
  })
  const pts: LeyVec[] = []
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pts.push(lineCross(lines[i], lines[j])!)
  return { id: 'quad', pts, lines }
}

export function gridLayout(): LeyLayout {
  const g = (x: number, y: number) => ({ x, y })
  const pts = [g(0, 0), g(-0.5, -0.5), g(0.5, -0.5), g(-0.5, 0.5), g(0.5, 0.5), g(0, -0.5), g(0, 0.5), g(-0.5, 0), g(0.5, 0)]
  const lines = [
    L('r1', g(-0.5, -0.5), g(0.5, -0.5)), L('r2', g(-0.5, 0), g(0.5, 0)), L('r3', g(-0.5, 0.5), g(0.5, 0.5)),
    L('c1', g(-0.5, -0.5), g(-0.5, 0.5)), L('c2', g(0, -0.5), g(0, 0.5)), L('c3', g(0.5, -0.5), g(0.5, 0.5)),
    L('d1', g(-0.5, -0.5), g(0.5, 0.5)), L('d2', g(-0.5, 0.5), g(0.5, -0.5)),
  ]
  return { id: 'grid', pts, lines }
}

export function pappusLayout(): LeyLayout {
  const A = [{ x: -0.6, y: -0.45 }, { x: -0.1, y: -0.5 }, { x: 0.5, y: -0.56 }]
  const B = [{ x: -0.5, y: 0.5 }, { x: 0.05, y: 0.45 }, { x: 0.6, y: 0.4 }]
  const C3 = X(A[0], B[1], A[1], B[0]), C2 = X(A[0], B[2], A[2], B[0]), C1 = X(A[1], B[2], A[2], B[1])
  const pts = [...A, ...B, C1, C2, C3]
  const lines = [
    L('A', A[0], A[2]), L('B', B[0], B[2]),
    L('l1', A[0], B[1]), L('l2', A[1], B[0]), L('l3', A[0], B[2]),
    L('l4', A[2], B[0]), L('l5', A[1], B[2]), L('l6', A[2], B[1]),
    L('C', C1, C3),
  ]
  return { id: 'pappus', pts, lines }
}

export function desarguesLayout(): LeyLayout {
  const O = { x: 0, y: 0.75 }
  const A = { x: -0.55, y: -0.35 }, B = { x: 0.05, y: -0.6 }, C = { x: 0.6, y: -0.3 }
  const k = (p: LeyVec, t: number) => ({ x: O.x + (p.x - O.x) * t, y: O.y + (p.y - O.y) * t })
  const A2 = k(A, 0.55), B2 = k(B, 0.4), C2 = k(C, 0.7)
  const P = X(A, B, A2, B2), Q = X(B, C, B2, C2), Rr = X(C, A, C2, A2)
  const pts = fit([O, A, B, C, A2, B2, C2, P, Q, Rr])
  const [o, a, b, c, a2, b2, c2, p, q] = pts
  const lines = [L('d0', o, a), L('d1', o, b), L('d2', o, c), L('d3', a, b), L('d4', a2, b2), L('d5', b, c), L('d6', b2, c2), L('d7', c, a), L('d8', c2, a2), L('d9', p, q)]
  return { id: 'desargues', pts, lines }
}

/** Richest layout for the line cap and point count; extra points sit along the lines. */
export function bestLayout(maxLines: number, nPoints: number): LeyLayout | null {
  const pick = [desarguesLayout(), pappusLayout(), gridLayout(), quadLayout()]
    .find(l => l.lines.length <= maxLines && l.pts.length <= nPoints)
  if (!pick) {
    if (maxLines < 1 || nPoints < 3) return null
    const pts = Array.from({ length: nPoints }, (_, i) => ({ x: -0.8 + (1.6 * i) / Math.max(1, nPoints - 1), y: 0 }))
    return { id: 'line', pts, lines: [L('s0', pts[0], pts[pts.length - 1])] }
  }
  const pts = [...pick.pts]
  for (let j = 0; pts.length < nPoints; j++) {
    const ln = pick.lines[j % pick.lines.length]
    const c = chord(ln)
    if (!c) break
    const f = 0.12 + ((j * 0.618) % 1) * 0.76
    pts.push({ x: c[0].x + (c[1].x - c[0].x) * f, y: c[0].y + (c[1].y - c[0].y) * f })
  }
  return { ...pick, pts }
}
