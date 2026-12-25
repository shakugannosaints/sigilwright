import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { judgeWeeklyWork, weeklyFixture, WeeklyGame, weeklyTrial } from '../src/core/economy/weekly'
import { R } from '../src/core/registry'
import { importDesignPackage } from '../src/core/save/designPackage'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { anchoredShapes } from '../src/core/sigil/features'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'

// The sixteen editable reproductions from the first supply challenge.
const bundle = importDesignPackage(readFileSync(new URL('./fixtures/overlap-check.txt', import.meta.url), 'utf8').trim())
const drawing = (key: string) => bundle.designs.find(d => d.name.startsWith(key + ' '))!.doc
const trial = weeklyTrial(Date.parse('2026-12-25T00:00:00+08:00') / 1000)
const weekly = new WeeklyGame(trial).ctx()
const ctx = defaultContext({ wardTier: 6, capacity: 1000, precision: .001 })
const score = (doc: SigilDoc) => judgeWeeklyWork(trial, weeklyFixture(doc)).score
const winds = (doc: SigilDoc) => analyze(doc, weekly).cores.filter(c => c.core.kind === 'spokes').map(c => c.core.sides)
const reversed = (doc: SigilDoc) => ({ ...doc, shapes: [...doc.shapes].reverse().map((s, i) => ({ ...s, id: 's' + (i + 1), seq: i + 1 })) })
const line = (d: SigilDoc, x1: number, x2: number, y = 0) => addShape(d, 'segment', { x1, x2, y1: y, y2: y }).doc

describe('settlement of shared ink', () => {
  it.each(['A', 'D'])('settles adjacent outlines in either drawing order (%s)', key => {
    const first = drawing(key + '1'), second = drawing(key + '2')
    const summary = (d: SigilDoc) => {
      const a = analyze(d, weekly)
      return [a.shapesActive, a.load, a.weight, a.junctions, a.output, score(d)]
    }
    expect(winds(first)).toEqual([4])
    expect(summary(first)).toEqual(summary(second))
    expect(summary(reversed(first))).toEqual(summary(first))
    if (key === 'A') expect(score(first)).toBeGreaterThanOrEqual(1000)
  })

  it.each(['B1', 'B2', 'B3', 'C1', 'C2', 'E1', 'E2'])('retains every endpoint-backed spoke in %s', key => {
    const d = drawing(key)
    expect(winds(d)).toEqual(Array(key.startsWith('C') ? 1 : 4).fill(4))
    if (key.startsWith('E')) {
      expect(analyze(d, weekly).symmetry.n).toBe(16)
      expect(score(d)).toBeGreaterThanOrEqual(1000)
    }
  })

  it('does not pay for retracing four, seven or all eight star edges', () => {
    const base = analyze(drawing('F1'), weekly)
    for (const key of ['F2', 'F3', 'F4']) {
      const a = analyze(drawing(key), weekly)
      expect(a.weight).toBe(base.weight)
      expect(a.m).toBe(base.m)
      expect(anchoredShapes(a.features)).toHaveLength(0)
    }
  })

  it('keeps the square licence without manufacturing contacts from star chords', () => {
    const a = analyze(drawing('F5'), weekly)
    expect(a.cores.some(c => c.core.rule === 'core.square')).toBe(true)
    expect(a.junctions).toBe(0)
    expect(a.features.points).toHaveLength(0)
    expect(anchoredShapes(a.features)).toHaveLength(0)
  })

  it('counts a side shared by two squares only once, and accepts a real third stroke', () => {
    const side = { R: .3 * Math.SQRT2, rot: Math.PI / 4, cy: 0 }
    const left = addShape(emptyDoc(), 'square', { ...side, cx: -.3 }).doc
    const pair = addShape(left, 'square', { ...side, cx: .3 }).doc
    const cross = line(pair, -.2, .2)
    expect(analyze(cross, ctx).junctions).toBe(0)
    const third = addShape(cross, 'segment', { x1: -.2, y1: -.2, x2: .2, y2: .2 }).doc
    expect(analyze(third, ctx).junctions).toBe(1)
  })

  it('chooses the same representative for near duplicates at a polygon edge', () => {
    const base = addShape(emptyDoc(), 'square', { R: .3 * Math.SQRT2, rot: Math.PI / 4, cx: 0, cy: 0 }).doc
    const d = line(line(base, -.3, .3, .3), -.3, .3, .3007)
    const a = analyze(d, ctx), b = analyze(reversed(d), ctx)
    expect(a.symmetry.n).toBe(4)
    expect([a.symmetry.n, a.load, a.weight]).toEqual([b.symmetry.n, b.load, b.weight])
  })

  it('never turns a through-line, guide or ordinary polygon edge into a spoke', () => {
    const square = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .3 * Math.SQRT2, rot: Math.PI / 4 }).doc
    const top = addShape(square, 'segment', { x1: 0, y1: .3, x2: 0, y2: .7 }).doc
    const d = addShape(top, 'segment', { x1: 0, y1: .3, x2: 0, y2: 0 }).doc
    expect(winds(d)).toEqual([])
    expect(winds(line(d, -.3, .3, .3))).toEqual([])
    const split = line(line(d, -.3, 0, .3), 0, .3, .3)
    expect(winds(split)).toEqual([4])
    const guide = { ...split, shapes: split.shapes.map((s, i) => i === 4 ? { ...s, guide: true } : s) }
    expect(winds(guide)).toEqual([])
  })

  it('keeps a disqualifying direction even when the full outline is folded', () => {
    const square = addShape(emptyDoc(), 'square', { cx: 0, cy: 0, R: .3 * Math.SQRT2, rot: Math.PI / 4 }).doc
    let d = square
    for (const edge of R.primitives.must('square').geom(square.shapes[0].p).curves) if (edge.t === 'seg') {
      d = addShape(d, 'segment', { x1: edge.a.x, y1: edge.a.y, x2: edge.b.x, y2: edge.b.y }).doc
    }
    for (let i = 0; i < 3; i++) {
      const angle = Math.PI * 2 * i / 3
      d = addShape(d, 'segment', { x1: .3, y1: .3, x2: .3 + .2 * Math.cos(angle), y2: .3 + .2 * Math.sin(angle) }).doc
    }
    expect(winds({ ...d, shapes: d.shapes.slice(-3) })).toEqual([3])
    expect(winds(d)).toEqual([])
  })

  it.each(['tri', 'square', 'pent', 'hex', 'itri', 'star'])('ignores reversed and split retracing on %s', prim => {
    const p = { cx: 0, cy: 0, R: .6, rot: -Math.PI / 2, n: 7, k: 3, ax: 0, ay: .48, h: .65, w: .35 }
    const base = addShape(emptyDoc(), prim, p).doc
    const edge = R.primitives.must(prim).geom(p).curves[0]
    if (edge.t !== 'seg') throw new Error(prim)
    const { a, b } = edge, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
    const half = addShape(base, 'segment', { x1: b.x, y1: b.y, x2: x, y2: y }).doc
    const both = addShape(half, 'segment', { x1: x, y1: y, x2: a.x, y2: a.y }).doc
    for (const d of [half, both, reversed(both)]) {
      const result = analyze(d, ctx)
      expect(result.weight).toBe(analyze(base, ctx).weight)
      expect(anchoredShapes(result.features)).toHaveLength(0)
    }
  })

  it('counts a segment once across subdivisions, keeping genuine extensions and nearby distinct ink', () => {
    const d = line(emptyDoc(), -.6, .6), w = analyze(d, ctx).weight
    const repeated = line(line(d, .6, 0), 0, -.6)
    for (const copy of [repeated, reversed(repeated)]) {
      const a = analyze(copy, ctx)
      expect(a.weight).toBe(w)
      expect(anchoredShapes(a.features)).toHaveLength(0)
    }
    expect(analyze(line(d, .3, .7), ctx).weight).toBeCloseTo(w * 2)
    expect(analyze(line(d, -.2, .2, .0005), ctx).weight).toBeCloseTo(w * 2)
  })
})
