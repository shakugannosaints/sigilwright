import { afterAll, expect, it, vi } from 'vitest'
import { placeGuideTip } from '../src/ui/guide/Guide'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
afterAll(() => vi.unstubAllGlobals())

it('keeps a preferred side when it has room', () => {
  const p = placeGuideTip({ l: 100, t: 300, w: 100, h: 60 }, { w: 280, h: 100 }, { w: 1000, h: 700, minTop: 180 }, 'right')
  expect(p.side).toBe('right')
  expect(p.x).toBe(212)
  expect(p.height).toBe(100)
})

it('places a full-work-area hint inside the canvas below notifications', () => {
  const rect = { l: 280, t: 74, w: 620, h: 646 }
  const size = { w: 288, h: 88 }
  expect(placeGuideTip(rect, size, { w: 1280, h: 720, minTop: 248 }, 'inside')).toMatchObject({
    side: 'inside', x: 446, y: 248, height: 88,
  })
  expect(placeGuideTip(rect, size, { w: 1280, h: 720, minTop: 122 }, 'inside').y).toBe(122)
})

it('caps a narrow-screen tutorial above the target instead of covering it', () => {
  const rect = { l: 22, t: 509, w: 338, h: 132 }
  const p = placeGuideTip(rect, { w: 288, h: 240 }, { w: 390, h: 760, minTop: 330 }, 'right')
  expect(p.side).toBe('top')
  expect(p.height).toBe(167)
  expect(p.y).toBe(330)
  expect(p.y + p.height).toBeLessThan(rect.t)
})

it('uses the larger space below a target near the goal bar', () => {
  const rect = { l: 22, t: 350, w: 268, h: 132 }
  const p = placeGuideTip(rect, { w: 288, h: 400 }, { w: 320, h: 760, minTop: 330 }, 'right')
  expect(p.side).toBe('bottom')
  expect(p.y).toBeGreaterThan(rect.t + rect.h)
  expect(p.y + p.height).toBeLessThanOrEqual(752)
})

it('keeps capped horizontal tips below the goal bar and inside the viewport', () => {
  const p = placeGuideTip({ l: 100, t: 300, w: 100, h: 60 }, { w: 280, h: 1000 }, { w: 1000, h: 700, minTop: 180 }, 'right')
  expect(p.side).toBe('right')
  expect(p.y).toBe(180)
  expect(p.y + p.height).toBe(692)
})
