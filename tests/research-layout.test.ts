import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { researchLayout, unifiedResearchNodes } from '../src/ui/codex/researchLayout'

type Point = { x: number; y: number }
function renderedSegments(d: string): { a: Point; b: Point }[] {
  const tokens = d.match(/[MLQ]|-?\d+(?:\.\d+)?/g)!
  const result: { a: Point; b: Point }[] = []
  let i = 0, p = { x: 0, y: 0 }
  const point = () => ({ x: Number(tokens[i++]), y: Number(tokens[i++]) })
  while (i < tokens.length) {
    const command = tokens[i++]
    if (command === 'M') p = point()
    else if (command === 'L') { const b = point(); result.push({ a: p, b }); p = b }
    else if (command === 'Q') {
      const a = p, control = point(), end = point()
      for (let step = 1; step <= 8; step++) {
        const t = step / 8, s = 1 - t
        const b = { x: s * s * a.x + 2 * s * t * control.x + t * t * end.x,
          y: s * s * a.y + 2 * s * t * control.y + t * t * end.y }
        result.push({ a: p, b }); p = b
      }
    } else throw new Error(`Unexpected SVG command ${command}`)
  }
  return result
}

function crossesCard(a: Point, b: Point, p: Point, w: number, h: number): boolean {
  let lo = 0, hi = 1
  for (const [start, delta, min, max] of [[a.x, b.x - a.x, p.x + .01, p.x + w - .01], [a.y, b.y - a.y, p.y + .01, p.y + h - .01]]) {
    if (Math.abs(delta) < 1e-9) { if (start < min || start > max) return false }
    else {
      const x = (min - start) / delta, y = (max - start) / delta
      lo = Math.max(lo, Math.min(x, y)); hi = Math.min(hi, Math.max(x, y))
    }
  }
  return lo <= hi
}

describe('research tree layout', () => {
  it('gives every research node a distinct position within its branch', () => {
    const cells = new Map<string, string>()
    for (const r of R.research.all().filter(r => !r.retired)) {
      const cell = `${r.campaign ?? 'ordinary'}:${r.branch}:${r.col}:${r.row}`
      expect(cells.get(cell), `${r.id} overlaps ${cells.get(cell)} at ${cell}`).toBeUndefined()
      cells.set(cell, r.id)
    }
  })

  it('joins later studies to original branches without changing content or original grid coordinates', () => {
    const all = R.research.all().filter(r => !r.disabled && !r.retired)
    const before = JSON.stringify(all)
    for (const branch of new Set(all.map(r => r.branch))) {
      const original = all.filter(r => r.branch === branch), nodes = unifiedResearchNodes(original)
      expect(new Set(nodes.map(r => `${r.col}:${r.row}`)).size).toBe(nodes.length)
      expect(unifiedResearchNodes([...original].reverse()).reverse()).toEqual(nodes)
      for (const r of nodes.filter(r => !r.campaign)) expect(r.col).toBe(R.research.must(r.id).col)
    }
    expect(JSON.stringify(all)).toBe(before)
  })

  it('reserves enough columns for each complete chapter of engineering', () => {
    let previousRight = -1
    for (const course of BAL.progression.courses) {
      const nodes = Array.from({ length: course.count }, (_, i) => R.research.must(`r.course.${course.chapter}.${i + 1}`))
      expect(Math.min(...nodes.map(r => r.col))).toBeGreaterThan(previousRight)
      previousRight = Math.max(...nodes.map(r => r.col))
    }
  })

  it('closes empty lanes while preserving the original row and column order across tiers and research types', () => {
    const nodes = [
      { id: 'feature', col: 4, row: 3, tier: 1, requires: [] },
      { id: 'r.course.1.1', col: 8, row: 6, tier: 1, requires: ['feature'] },
      { id: 'r.course.1.2', col: 8, row: 7, tier: 1, requires: ['r.course.1.1'] },
      { id: 'future', col: 14, row: 4, tier: 2, requires: ['r.course.1.2'] },
    ]
    const before = JSON.stringify(nodes)
    const layout = researchLayout(nodes, { w: 188, h: 86, scale: 1 })
    expect(JSON.stringify(nodes)).toBe(before)
    expect(layout.positions.get('feature')).toEqual({ x: 0, y: 0 })
    expect(layout.positions.get('future')).toEqual({ x: 472, y: 108 })
    const a = layout.positions.get('r.course.1.1')!, b = layout.positions.get('r.course.1.2')!
    expect(b.y - a.y).toBe(108)
    expect(a.x).toBeGreaterThan(layout.positions.get('feature')!.x)
    expect(a.y).toBeGreaterThan(layout.positions.get('future')!.y)
    const retiered = nodes.map(r => ({ ...r, tier: 6 }))
    expect(researchLayout(retiered, { w: 188, h: 86, scale: 1 }).positions).toEqual(layout.positions)
  })

  it.each([1, 1.5])('keeps all registered cards separate and within their branches at font scale %s', scale => {
    const all = R.research.all().filter(r => !r.disabled && !r.retired)
    for (const branch of new Set(all.map(r => r.branch))) {
      const nodes = unifiedResearchNodes(all.filter(r => r.branch === branch))
      const w = 188 * scale, h = 86 * scale
      const layout = researchLayout(nodes, { w, h, scale })
      expect(layout.positions.size).toBe(nodes.length)
      expect(layout.links.map(l => l.key).sort()).toEqual(nodes.flatMap(r => r.requires.filter(id => nodes.some(p => p.id === id)).map(id => `${id}-${r.id}`)).sort())
      const points = [...layout.positions.entries()]
      for (let i = 0; i < points.length; i++) {
        const [id, p] = points[i]
        expect(p.x).toBeGreaterThanOrEqual(0)
        expect(p.y).toBeGreaterThanOrEqual(0)
        expect(p.x + w).toBeLessThanOrEqual(layout.width)
        expect(p.y + h).toBeLessThanOrEqual(layout.height)
        for (const [other, q] of points.slice(i + 1)) {
          expect(p.x + w <= q.x || q.x + w <= p.x || p.y + h <= q.y || q.y + h <= p.y, `${id} overlaps ${other}`).toBe(true)
          expect(Math.sign(p.x - q.x), `${id} and ${other} changed column order`).toBe(Math.sign(nodes.find(r => r.id === id)!.col - nodes.find(r => r.id === other)!.col))
          expect(Math.sign(p.y - q.y), `${id} and ${other} changed row order`).toBe(Math.sign(R.research.must(id).row - R.research.must(other).row))
        }
      }
    }
  })

  it.each([1, 1.15, 1.3, 1.5])('routes every real prerequisite without covering cards or merging unrelated paths at scale %s', scale => {
    const all = R.research.all().filter(r => !r.disabled && !r.retired)
    const w = 188 * scale, h = 86 * scale
    for (const branch of new Set(all.map(r => r.branch))) {
      const nodes = unifiedResearchNodes(all.filter(r => r.branch === branch)), layout = researchLayout(nodes, { w, h, scale })
      const overlaps: string[] = []
      const segments = layout.links.flatMap(link => {
        expect(link.d).not.toMatch(/NaN|Infinity|[CHV]/)
        for (const p of link.points) {
          expect(p.x).toBeGreaterThanOrEqual(0); expect(p.y).toBeGreaterThanOrEqual(0)
          expect(p.x).toBeLessThanOrEqual(layout.width); expect(p.y).toBeLessThanOrEqual(layout.height)
        }
        const a = link.points[0], b = link.points[link.points.length - 1]
        const onBorder = (p: Point, at: Point) => ((p.x === at.x || p.x === at.x + w) && p.y > at.y && p.y < at.y + h)
          || ((p.y === at.y || p.y === at.y + h) && p.x > at.x && p.x < at.x + w)
        expect(onBorder(a, layout.positions.get(link.prerequisite)!)).toBe(true)
        expect(onBorder(b, layout.positions.get(link.dependent)!)).toBe(true)
        for (const segment of renderedSegments(link.d)) for (const [id, p] of layout.positions) {
          if (crossesCard(segment.a, segment.b, p, w, h)) overlaps.push(`${link.key} covers ${id}`)
        }
        return link.points.slice(1).map((b, i) => ({ a: link.points[i], b, key: link.key }))
      })
      for (let i = 0; i < segments.length; i++) for (const q of segments.slice(i + 1)) {
        const p = segments[i]
        if (p.key === q.key) continue
        const horizontal = p.a.y === p.b.y && q.a.y === q.b.y && Math.abs(p.a.y - q.a.y) < 1e-6
        const vertical = p.a.x === p.b.x && q.a.x === q.b.x && Math.abs(p.a.x - q.a.x) < 1e-6
        const shared = (a: number, b: number, c: number, d: number) => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d)) > 1e-6
        if (horizontal && shared(p.a.x, p.b.x, q.a.x, q.b.x) || vertical && shared(p.a.y, p.b.y, q.a.y, q.b.y)) overlaps.push(`${p.key} merges with ${q.key}`)
      }
      expect(overlaps).toEqual([])
      const reversed = researchLayout([...nodes].reverse(), { w, h, scale })
      expect(reversed.positions).toEqual(layout.positions)
      expect(reversed.links).toEqual(layout.links)
    }
  })

  it('routes long top-row links and skipped vertical prerequisites around intervening cards', () => {
    for (const horizontal of [true, false]) {
      const nodes = Array.from({ length: 4 }, (_, i) => ({ id: `n${i}`, col: horizontal ? i : 0, row: horizontal ? 0 : i, requires: i === 3 ? ['n0'] : [] }))
      const layout = researchLayout(nodes, { w: 188, h: 86, scale: 1 })
      expect(layout.positions.get('n0')).toEqual({ x: 0, y: 0 })
      expect(layout.links).toHaveLength(1)
      for (const s of renderedSegments(layout.links[0].d)) for (const [id, at] of layout.positions)
        expect(crossesCard(s.a, s.b, at, 188, 86), `covers ${id}`).toBe(false)
    }
  })
})
