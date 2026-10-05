import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'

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
})
