import { describe, expect, it } from 'vitest'
import { toolbarLayout } from '../src/ui/studio/toolbarLayout'

const groups = [{ id: 'shape', count: 7 }, { id: 'line', count: 2 }, { id: 'curve', count: 4 }, { id: 'nest', count: 1 }]
describe('adaptive editor toolbar', () => {
  it('keeps one column when all tools fit', () => {
    const r = toolbarLayout(groups, 2, 4, 820, false)
    expect(r.lanes).toBe(1)
    expect(r.collapsed.size).toBe(0)
  })
  it('uses two columns without folding tools in a shorter challenge canvas', () => {
    const r = toolbarLayout(groups, 2, 4, 440, false)
    expect(r.lanes).toBe(2)
    expect(r.collapsed.size).toBe(0)
  })
  it('folds the largest group first only after two columns are insufficient', () => {
    const r = toolbarLayout(groups, 2, 4, 300, false)
    expect(r.lanes).toBe(2)
    expect([...r.collapsed]).toEqual(['shape'])
  })
  it('retains access to single-tool groups even when all larger groups must fold', () => {
    expect([...toolbarLayout(groups, 2, 4, 200, false).collapsed]).toEqual(['shape', 'curve', 'line'])
  })
  it('tries two rows before folding groups on phones', () => {
    const r = toolbarLayout(groups, 2, 4, 490, true)
    expect(r.lanes).toBe(2)
    expect(r.collapsed.size).toBe(0)
  })
  it('adds desktop columns when a very short canvas cannot hold folded groups', () => {
    const r = toolbarLayout(groups, 2, 5, 180, false)
    expect(r.lanes).toBeGreaterThan(2)
    expect([...r.collapsed]).toEqual(['shape', 'curve', 'line'])
  })
  it('budgets the paint button before the first separator with touch gaps', () => {
    const r = toolbarLayout(groups, 3, 5, 374, true)
    expect(r.lanes).toBe(2)
    expect([...r.collapsed]).toEqual(['shape', 'curve', 'line'])
  })
  it('adds a phone row when folded tools still exceed a 320px viewport', () => {
    const r = toolbarLayout(groups, 3, 5, 304, true)
    expect(r.lanes).toBe(3)
    expect([...r.collapsed]).toEqual(['shape', 'curve', 'line'])
  })
})
