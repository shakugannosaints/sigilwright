import { describe, expect, it } from 'vitest'
import { moveResource, resourceOrder, saveResourceOrder } from '../src/ui/shell/resourceOrder'

describe('resource display preferences', () => {
  it('keeps automatic priorities for existing settings without a preference', () => {
    expect(resourceOrder(['mana', 'seal', 'insight'], undefined)).toEqual(['mana', 'seal', 'insight'])
  })
  it('restores saved priorities when resources reappear and appends new resources', () => {
    const saved = ['crown', 'seal', 'mana']
    expect(resourceOrder(['mana', 'seal', 'fire'], saved)).toEqual(['seal', 'mana', 'fire'])
    expect(resourceOrder(['mana', 'seal', 'fire', 'crown'], JSON.parse(JSON.stringify(saved)))).toEqual(['crown', 'seal', 'mana', 'fire'])
  })
  it('ignores duplicates, unknown IDs and invalid saved values', () => {
    expect(resourceOrder(['mana', 'seal'], ['seal', 'seal', null, 'missing'])).toEqual(['seal', 'mana'])
    expect(resourceOrder(['mana', 'seal'], 'seal')).toEqual(['mana', 'seal'])
  })
  it('moves in both directions without mutating the current order and clamps keyboard endpoints', () => {
    const order = ['mana', 'seal', 'insight', 'fire']
    expect(moveResource(order, 'mana', 2)).toEqual(['seal', 'insight', 'mana', 'fire'])
    expect(moveResource(order, 'fire', -1)).toEqual(['fire', 'mana', 'seal', 'insight'])
    expect(moveResource(order, 'seal', 99)).toEqual(['mana', 'insight', 'fire', 'seal'])
    expect(moveResource(order, 'missing', 0)).toBe(order)
    expect(order).toEqual(['mana', 'seal', 'insight', 'fire'])
  })
  it('keeps unavailable resources when the visible strip is reordered', () => {
    const saved = saveResourceOrder(['fire', 'mana'], ['crown', 'mana', 'seal', 'seal'])
    expect(saved).toEqual(['fire', 'mana', 'crown', 'seal'])
    expect(resourceOrder(['mana', 'seal', 'fire', 'crown', 'insight'], saved)).toEqual(['fire', 'mana', 'crown', 'seal', 'insight'])
    expect(saveResourceOrder(['mana'], null)).toEqual(['mana'])
  })
})
