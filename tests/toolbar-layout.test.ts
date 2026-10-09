import { describe, expect, it } from 'vitest'
import { toolbarLayout } from '../src/ui/studio/toolbarLayout'

const groups = [{ id: 'shape', count: 7 }, { id: 'line', count: 2 }, { id: 'curve', count: 4 }, { id: 'nest', count: 1 }]
describe('adaptive editor toolbar', () => {
  it('keeps one column when all tools fit', () => {
    const r = toolbarLayout(groups, 4, 820, false)
    expect(r.lanes).toBe(1)
    expect(r.collapsed.size).toBe(0)
  })
  it('uses two columns without folding tools in a shorter challenge canvas', () => {
    const r = toolbarLayout(groups, 4, 440, false)
    expect(r.lanes).toBe(2)
    expect(r.collapsed.size).toBe(0)
  })
  it('folds the largest group first only after two columns are insufficient', () => {
    const r = toolbarLayout(groups, 4, 300, false)
    expect(r.lanes).toBe(2)
    expect([...r.collapsed]).toEqual(['shape'])
  })
  it('retains access to single-tool groups even when all larger groups must fold', () => {
    expect([...toolbarLayout(groups, 4, 200, false).collapsed]).toEqual(['shape', 'curve', 'line'])
  })
  it('tries two rows before folding groups on phones', () => {
    const r = toolbarLayout(groups, 4, 490, true)
    expect(r.lanes).toBe(2)
    expect(r.collapsed.size).toBe(0)
  })
  it('adds desktop columns when a very short canvas cannot hold folded groups', () => {
    const r = toolbarLayout(groups, 5, 180, false)
    expect(r.lanes).toBeGreaterThan(2)
    expect([...r.collapsed]).toEqual(['shape', 'curve', 'line'])
    expect(toolbarLayout(groups, 5, 180, true).lanes).toBe(2)
  })
})
