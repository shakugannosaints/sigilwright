import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { dist } from '../src/core/math/vec'
import { arcInfo } from '../src/content/primitives/curves'
import { nearestHandle } from '../src/ui/studio/selection'
import { baseDrawing, matrix, targets } from './fixtures/arc-width-cases'

const arc = R.primitives.must('arc')
const chord = { x1: -.5, y1: 0, x2: .5, y2: 0 }

describe('arc sagitta is independent of drawing size', () => {
  it.each([-.001, .001, -1e-10, 1e-10])('preserves a directly entered sagitta of %s', h => {
    const p = { ...chord, h }, info = arcInfo(p)
    expect(info.h).toBe(h)
    expect(info.bulge).toEqual({ x: 0, y: h })
    expect(info.path[Math.floor(info.path.length / 2)].y).toBeCloseTo(h, 14)
    expect(info.path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  })

  it.each([0, -1e-14, 1e-14])('renders a numerically straight arc (%s) without inventing a circle', h => {
    const p = { ...chord, h }, info = arcInfo(p), geom = arc.geom(p)
    expect(info.h).toBe(h)
    expect(info.path).toEqual([{ x: -.5, y: 0 }, { x: .5, y: 0 }])
    expect(geom.arc).toBeUndefined()
    expect(geom.size).toBe(1)
    expect(arc.load(p)).toBe(.25)
    expect(Object.values(info.c).every(Number.isFinite)).toBe(true)
  })

  it('handles coincident endpoints without a phantom loop', () => {
    const geom = arc.geom({ x1: .2, y1: -.3, x2: .2, y2: -.3, h: .1 })
    expect(geom.arc).toBeUndefined()
    expect(geom.curves).toEqual([{ t: 'seg', a: { x: .2, y: -.3 }, b: { x: .2, y: -.3 } }])
    expect(geom.size).toBe(0)
    expect(geom.extent).toBeCloseTo(Math.hypot(.2, -.3), 14)
  })

  it.each([-1, 1])('retains a nearly complete major arc in either direction (%s)', h => {
    const info = arcInfo({ x1: -1e-10, y1: 0, x2: 1e-10, y2: 0, h })
    expect(Math.abs(info.sweep)).toBeCloseTo(2 * Math.PI, 8)
    expect(info.sweep * h).toBeLessThan(0)
    expect(info.path[Math.floor(info.path.length / 2)].y).toBeCloseTo(h, 12)
    expect(info.path.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  })

  it.each([-.7, -.05, .05, .7])('keeps circle geometry and tangents under scaling (%s)', h => {
    const original = arcInfo({ ...chord, h })
    for (const scale of [1e-5, .01, 2]) {
      const changed = arcInfo({ x1: -.5 * scale, y1: 0, x2: .5 * scale, y2: 0, h: h * scale })
      expect(dist(changed.c, { x: original.c.x * scale, y: original.c.y * scale })).toBeLessThan(1e-12)
      expect(Math.abs(changed.r - original.r * scale)).toBeLessThan(1e-12)
      expect(Math.abs(changed.sweep - original.sweep)).toBeLessThan(1e-12)
      expect(dist(changed.t0, original.t0)).toBeLessThan(1e-12)
      expect(dist(changed.t1, original.t1)).toBeLessThan(1e-12)
    }
  })
})

describe('small arc handle selection', () => {
  it.each([.02, .03, .04, .043])('selects the bulge instead of an endpoint at default zoom (R=%s)', radius => {
    const target = targets(baseDrawing(radius, Math.PI / 2), true)[0]
    const p = arc.create(target.a, target.b, { defaultSize: .5 })
    const handles = arc.handles(p), bulge = handles.find(h => h.id === 'bulge')!
    const screenScale = 241.08
    // Endpoint a occurs first, and its hit area overlaps the exact bulge point.
    expect(dist(handles[0].p, bulge.p) * screenScale).toBeLessThan(10)
    for (const pointerScale of [1, 1.8]) {
      expect(nearestHandle(handles, bulge.p, 10 * pointerScale / screenScale)?.id).toBe('bulge')
      expect(nearestHandle(handles, handles[0].p, 10 * pointerScale / screenScale)?.id).toBe('a')
    }
  })

  it('does not acquire a distant handle and preserves order for exact ties', () => {
    const handles = [{ id: 'a', p: { x: -1, y: 0 } }, { id: 'b', p: { x: 1, y: 0 } }]
    expect(nearestHandle(handles, { x: 0, y: 0 }, .5)).toBeUndefined()
    expect(nearestHandle(handles, { x: 0, y: 0 }, 1)).toBe(handles[0])
    expect(nearestHandle(handles, { x: .25, y: 0 }, 2)).toBe(handles[1])
  })
})

describe('pentagon constant width through the production snap and drag path', () => {
  for (const row of matrix()) {
    it(`R=${row.radius}, rotation=${row.rotation}, clockwise=${row.clockwise}`, () => {
      expect(row.snapError).toBeLessThan(1e-12)
      expect(row.actualH).toBeCloseTo(row.expectedH!, 12)
      expect(row.centerError).toBeLessThan(1e-9)
      expect(row.reversed).toBe(0)
      // Drawing precision remains a gameplay gate, even after the geometry fix.
      expect(row.width).toBe(row.radius >= row.precision)
      if (row.radius >= row.precision) expect(row.inactive).toEqual([])
      else expect(row.inactive).toContainEqual({ id: 's1', reason: 'precision' })
    })
  }
})
