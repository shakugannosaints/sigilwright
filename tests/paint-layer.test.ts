import { describe, expect, it } from 'vitest'
import { paintLayer, type PaintScene } from '../src/core/paint/scene'
import type { PaintGeometry } from '../src/core/paint/geometry'

const geometry = (line: number): PaintGeometry => ({ strokes: [], line, surface: 0, complete: true })
const scene = (layers: Map<string, PaintGeometry>): PaintScene => ({ layers, references: [], used: 0, dilution: 1, complete: true })

describe('paint scene layer lookup', () => {
  it('chooses the deepest matching owner independently of insertion order', () => {
    const root = geometry(1), child = geometry(2), nested = geometry(3), sibling = geometry(4)
    const layers: [string, PaintGeometry][] = [['', root], ['d1/s1/', child], ['d1/s1/s2/', nested], ['d1/s9/', sibling]]
    for (let i = 0; i < layers.length; i++) {
      const rotated = scene(new Map([...layers.slice(i), ...layers.slice(0, i)]))
      expect(paintLayer(rotated, 'd1/s1/s2/core')).toBe(nested)
      expect(paintLayer(rotated, 'd1/s1/core')).toBe(child)
      expect(paintLayer(rotated, 'd1/s9/core')).toBe(sibling)
      expect(paintLayer(rotated, 'other/core')).toBe(root)
    }
  })

  it('keeps the empty child layer as a barrier to inherited parent paint', () => {
    const root = geometry(1), unpainted = geometry(0)
    const current = scene(new Map([['d1/s1/', unpainted], ['d1/', root]]))
    expect(paintLayer(current, 'd1/s1/deep/core')).toBe(unpainted)
    expect(paintLayer(current, 'd1/s10/core')).toBe(root)
    expect(paintLayer(current, 'd2/core')).toBeUndefined()
    expect(paintLayer(scene(new Map()), 'core')).toBeUndefined()
  })
})
