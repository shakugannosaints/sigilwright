import { describe, expect, it } from 'vitest'
import { inTipTransit } from '../src/ui/kit/tipTransit'

describe('tooltip crossing corridor', () => {
  const box = { left: 120, top: 110, right: 320, bottom: 230 }
  it('protects the gap and diagonal path to the controls', () => {
    const start = { x: 90, y: 90 }
    for (const p of [{ x: 93, y: 93 }, { x: 110, y: 104 }, { x: 180, y: 105 }, { x: 300, y: 120 }]) {
      expect(inTipTransit(p, start, box)).toBe(true)
    }
  })
  it('releases movement away from the window and handles a flipped popup', () => {
    expect(inTipTransit({ x: 50, y: 70 }, { x: 90, y: 90 }, box)).toBe(false)
    expect(inTipTransit({ x: 355, y: 250 }, { x: 390, y: 270 }, box)).toBe(true)
    expect(inTipTransit({ x: 460, y: 290 }, { x: 390, y: 270 }, box)).toBe(false)
  })
  it('accepts boundary crossings without treating a far collinear point as safe', () => {
    expect(inTipTransit({ x: 350, y: 102 }, { x: 390, y: 102 }, box)).toBe(true)
    expect(inTipTransit({ x: 500, y: 102 }, { x: 390, y: 102 }, box)).toBe(false)
  })
})
