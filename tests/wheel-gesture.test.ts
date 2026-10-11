import { expect, it } from 'vitest'
import { normalizeReadingZoom, readingZoomAfterWheel, wheelGesture } from '../src/ui/kit/wheelGesture'

const event = { ctrlKey: false, metaKey: false, shiftKey: false, deltaX: 0, deltaY: 32, deltaMode: 0 }

it('keeps normal and sideways trackpad scrolling separate from zoom', () => {
  expect(wheelGesture(event, 600)).toMatchObject({ zoom: false, dx: 0, dy: 32 })
  expect(wheelGesture({ ...event, deltaX: 12 }, 600)).toMatchObject({ zoom: false, dx: 12, dy: 32 })
  expect(wheelGesture({ ...event, ctrlKey: true }, 600).zoom).toBe(true)
  expect(wheelGesture({ ...event, metaKey: true }, 600).zoom).toBe(true)
})

it('handles Shift wheels whether the browser reports a vertical or horizontal delta', () => {
  const vertical = wheelGesture({ ...event, shiftKey: true }, 600)
  const horizontal = wheelGesture({ ...event, shiftKey: true, deltaY: 0, deltaX: 32 }, 600)
  expect(vertical).toMatchObject({ dx: 32, dy: 0, zoom: false })
  expect(horizontal).toMatchObject({ dx: vertical.dx, dy: vertical.dy, zoom: false })
})

it('uses consistent physical distances for pixel, line and page wheel events', () => {
  const pixel = wheelGesture(event, 600)
  expect(wheelGesture({ ...event, deltaY: 2, deltaMode: 1 }, 600)).toEqual(pixel)
  expect(wheelGesture({ ...event, deltaY: 1, deltaMode: 2 }, 32)).toEqual(pixel)
})

it('rejects malformed reading preferences and clamps each region independently', () => {
  expect(normalizeReadingZoom(undefined)).toEqual({})
  expect(normalizeReadingZoom([])).toEqual({})
  expect(normalizeReadingZoom({ 'page.library': 1.3, 'page.album': 99, 'panel.codex.right': .1,
    'sheet.codex': 'large', dialog: NaN, browser: 2, 'page.studio': 1.2 })).toEqual({
    'page.library': 1.3, 'page.album': 1.75, 'panel.codex.right': .75,
  })
})

it('allows reading zoom in both directions and stops at its usable size limits', () => {
  expect(readingZoomAfterWheel(1, -160)).toBeGreaterThan(1)
  expect(readingZoomAfterWheel(1, 160)).toBeLessThan(1)
  expect(readingZoomAfterWheel(1, 1e5)).toBe(.75)
  expect(readingZoomAfterWheel(1, -1e5)).toBe(1.75)
})
