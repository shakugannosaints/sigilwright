import { describe, expect, it } from 'vitest'
import { buildLeySnapIndex, snap } from '../src/ui/ley/snap'
import type { LeyLine, LeyVec } from '../src/core/ley/ley'

// Frozen pre-index UI algorithm. Deliberately independent of the production
// index and lineCross so a changed predicate cannot update both sides at once.
function oldCross(a: LeyLine, b: LeyLine): LeyVec | null {
  const d1x = a.b.x - a.a.x, d1y = a.b.y - a.a.y, d2x = b.b.x - b.a.x, d2y = b.b.y - b.a.y
  const den = d1x * d2y - d1y * d2x
  if (Math.abs(den) < 1e-12) return null
  const s = ((b.a.x - a.a.x) * d2y - (b.a.y - a.a.y) * d2x) / den
  return { x: a.a.x + s * d1x, y: a.a.y + s * d1y }
}
const distance = (a: LeyVec, b: LeyVec) => Math.hypot(a.x - b.x, a.y - b.y)
function oldSnap(p: LeyVec, lines: readonly LeyLine[], nodes: readonly LeyVec[], skipLines = false) {
  let best: { p: LeyVec; kind: 'node' | 'cross' | 'line' | 'free'; d: number } = { p, kind: 'free', d: 0.04 }
  for (const n of nodes) { const d = distance(p, n); if (d < best.d) best = { p: n, kind: 'node', d } }
  if (best.kind === 'node') return best
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const c = oldCross(lines[i], lines[j])
    if (c && Math.hypot(c.x, c.y) <= 0.97) { const d = distance(p, c); if (d < best.d) best = { p: c, kind: 'cross', d } }
  }
  if (best.kind === 'cross' || skipLines) return best
  for (const l of lines) {
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, L2 = dx * dx + dy * dy
    if (L2 < 1e-12) continue
    const s = ((p.x - l.a.x) * dx + (p.y - l.a.y) * dy) / L2
    const q = { x: l.a.x + s * dx, y: l.a.y + s * dy }
    const d = distance(p, q)
    if (d < best.d) best = { p: q, kind: 'line', d }
  }
  return best
}
function oldMarks(lines: readonly LeyLine[]) {
  const points: LeyVec[] = []
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const p = oldCross(lines[i], lines[j])
    if (p && Math.hypot(p.x, p.y) <= 0.97) points.push(p)
  }
  return points
}
const line = (id: string, ax: number, ay: number, bx: number, by: number): LeyLine => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by } })
const mixedLines = (n: number) => Array.from({ length: n }, (_, i) => {
  const a = i * Math.PI / n, cx = .25 * Math.cos(i * 2.399963229728653), cy = .25 * Math.sin(i * 2.399963229728653)
  return line(`l${i}`, cx - Math.cos(a) * .7, cy - Math.sin(a) * .7, cx + Math.cos(a) * .7, cy + Math.sin(a) * .7)
})

describe('indexed ley snapping against the original UI algorithm', () => {
  it.each([0, 10, 30, 100])('preserves every query and displayed crossing for %i lines', n => {
    const lines = mixedLines(n), index = buildLeySnapIndex(lines)
    const nodes = Array.from({ length: 10 }, (_, i) => ({ x: .7 * Math.cos(i), y: .7 * Math.sin(i) }))
    expect(index.points).toEqual(oldMarks(lines))
    const probes = [...nodes, ...Array.from({ length: 100 }, (_, i) => ({ x: .96 * Math.cos(i * .123), y: .96 * Math.sin(i * .123) })),
      ...index.points.slice(0, 30), { x: -0.04, y: 0.04 }, { x: 1.02, y: 0 }]
    for (const p of probes) for (const skipLines of [false, true]) for (const targets of [[], nodes]) {
      expect(snap(p, lines, targets, skipLines, index)).toEqual(oldSnap(p, lines, targets, skipLines))
    }
  })

  it('keeps strict radius, node priority and original pair order across different cells', () => {
    const lines = [line('horizontal', 0, 0, 1, 0), line('positive', .02, -1, .02, 1), line('negative', -.02, -1, -.02, 1)]
    const index = buildLeySnapIndex(lines), p = { x: 0, y: 0 }
    expect(snap(p, lines, [], false, index)).toEqual(oldSnap(p, lines, []))
    expect(snap(p, lines, [], false, index).p.x).toBe(.02)
    expect(snap(p, lines, [{ x: .03, y: 0 }], false, index).kind).toBe('node')
    const boundary = [lines[0], line('boundary', .04, -1, .04, 1)]
    expect(snap(p, boundary, [], true, buildLeySnapIndex(boundary))).toEqual({ p, kind: 'free', d: .04 })
  })

  it('matches the original radius predicate across floating-point cell boundaries', () => {
    for (const center of [{ x: 0, y: 0 }, { x: .04, y: -.04 }, { x: -.12, y: .16 }]) {
      const lines = [line('h', center.x - .5, center.y, center.x + .5, center.y),
        line('v', center.x, center.y - .5, center.x, center.y + .5)]
      const index = buildLeySnapIndex(lines)
      for (const radius of [.04 * (1 - 1e-12), .04, .04 * (1 + 1e-12)]) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [Math.SQRT1_2, Math.SQRT1_2]]) {
          const p = { x: center.x + dx * radius, y: center.y + dy * radius }
          expect(snap(p, lines, [], true, index)).toEqual(oldSnap(p, lines, [], true))
        }
      }
    }
  })

  it('retains duplicate marks and the exact disk boundary, including dormant geometry', () => {
    const lines = [line('h', 0, 0, 1, 0), line('at', .97, -1, .97, 1),
      line('outside', .970000000001, -1, .970000000001, 1), line('inside', .969999999999, -1, .969999999999, 1),
      line('h-again', 0, 0, 1, 0), line('zero', 0, 0, 0, 0)]
    const index = buildLeySnapIndex(lines)
    expect(index.points).toEqual(oldMarks(lines))
    expect(index.points.filter(p => p.x === .97)).toHaveLength(2)
    expect(index.points.some(p => p.x > .97)).toBe(false)
    // No activation budget enters the UI index: saved dormant lines still snap.
    const many = mixedLines(300), dense = buildLeySnapIndex(many)
    expect(dense.points).toHaveLength(38966)
    for (const p of dense.points.slice(-5)) expect(snap(p, many, [], false, dense)).toEqual(oldSnap(p, many, []))
  })

  it('projects onto the infinite line and keeps first-line ties', () => {
    const lines = [line('short', 0, 0, .1, 0), line('parallel', 0, .02, .1, .02), line('zero', 0, 0, 0, 0)]
    for (const p of [{ x: .9, y: .01 }, { x: -.9, y: -.01 }, { x: 1e100, y: 0 }]) {
      expect(snap(p, lines, [], false, buildLeySnapIndex(lines))).toEqual(oldSnap(p, lines, []))
    }
  })

  it('excludes every occurrence of the dragged endpoint line without rebuilding other crossings', () => {
    const lines = [...mixedLines(30), line('l3', -.8, 0, .8, 0)], index = buildLeySnapIndex(lines)
    const targets = [{ x: .5, y: -.1 }]
    for (const excluded of ['l3', 'l0', 'missing']) for (const p of [...index.points.slice(0, 40), ...targets]) {
      expect(snap(p, lines, targets, false, index, excluded)).toEqual(oldSnap(p, lines.filter(l => l.id !== excluded), targets))
    }
  })

  it('keeps committed inputs unchanged across cancelled previews and restored revisions', () => {
    const committed = mixedLines(12), before = JSON.stringify(committed), original = buildLeySnapIndex(committed)
    const edited = committed.map(l => l.id === 'l3' ? { ...l, b: { x: .32, y: -.43 } } : l)
    const changed = buildLeySnapIndex(edited), p = { x: .11, y: -.07 }
    for (const [lines, index] of [[committed, original], [edited, changed], [committed, original]] as const) {
      expect(snap(p, lines, [], false, index)).toEqual(oldSnap(p, lines, []))
    }
    expect(JSON.stringify(committed)).toBe(before)
    // A caller cannot accidentally apply a prior revision's index to a new array.
    expect(snap(p, edited, [], false, original)).toEqual(oldSnap(p, edited, []))
    expect(original.points).toEqual(oldMarks(committed))
  })
})
