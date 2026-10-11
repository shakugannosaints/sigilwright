import { expect, it } from 'vitest'
import { wheelGesture } from '../src/ui/kit/wheelGesture'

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
