import { expect, it } from 'vitest'
import { zoomStarCamera, MIN_STAR_ZOOM } from '../src/ui/stars/useStarCamera'

it('keeps an off-centre star at the same relative screen position when zooming', () => {
  const camera = { x: 500, y: 300, zoom: 1 }, anchor = { x: 600, y: 350 }
  const next = zoomStarCamera(camera, 2, anchor)
  expect((anchor.x - next.x) * next.zoom).toBe((anchor.x - camera.x) * camera.zoom)
  expect((anchor.y - next.y) * next.zoom).toBe((anchor.y - camera.y) * camera.zoom)
  expect(zoomStarCamera(next, .5, anchor)).toEqual(camera)
})
it('limits scale and keeps the camera within reach of the chart', () => {
  const camera = { x: 500, y: 300, zoom: 1 }
  expect(zoomStarCamera(camera, 100).zoom).toBe(3)
  expect(zoomStarCamera(camera, .001).zoom).toBe(MIN_STAR_ZOOM)
  const edge = zoomStarCamera(camera, .5, { x: -1000, y: -1000 })
  expect(edge.x).toBeLessThanOrEqual(1000)
  expect(edge.y).toBeLessThanOrEqual(600)
})
