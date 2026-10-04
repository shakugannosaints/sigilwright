import { describe, expect, it } from 'vitest'
import { resourceOrder } from '../src/ui/shell/resourceOrder'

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
})
