import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { researchLayout } from '../src/ui/codex/researchLayout'

describe('research tree layout', () => {
  it('gives every research node a distinct position within its branch', () => {
    const cells = new Map<string, string>()
    for (const r of R.research.all().filter(r => !r.retired)) {
      const cell = `${r.branch}:${r.col}:${r.row}`
      expect(cells.get(cell), `${r.id} overlaps ${cells.get(cell)} at ${cell}`).toBeUndefined()
      cells.set(cell, r.id)
    }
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
      const nodes = all.filter(r => r.branch === branch)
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
          expect(Math.sign(p.x - q.x), `${id} and ${other} changed column order`).toBe(Math.sign(R.research.must(id).col - R.research.must(other).col))
          expect(Math.sign(p.y - q.y), `${id} and ${other} changed row order`).toBe(Math.sign(R.research.must(id).row - R.research.must(other).row))
        }
      }
    }
  })
})
