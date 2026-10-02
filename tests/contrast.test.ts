import { describe, expect, it } from 'vitest'
import { report } from '../tools/contrast/check'

describe('colour contrast tokens (R6 · B5)', () => {
  it('all functional text ≥ 4.5:1 and control outlines ≥ 3:1 on every panel surface', () => {
    const low = report().filter(r => !r.ok)
    expect(low).toEqual([])
  })
})
