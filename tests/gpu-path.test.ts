import { expect, it } from 'vitest'
import { gpuColor, gpuStroke, prepareGpuGeometry } from '../src/ui/sigil/gpu-path'
import { GpuPainter } from '../src/ui/sigil/gpu-painter'
import type { PaintPath, PaintPlan } from '../src/ui/sigil/tile-plan'

const scene = (...paths: PaintPath[]): PaintPlan => ({ roots: [], definitions: [{ key: 'a', depth: 0, extent: 2, children: [], paths }] })

it('preserves full circular subpaths, independent segments and closed round contours', () => {
  expect(gpuStroke('M-1,0a1,1 0 1,0 2,0a1,1 0 1,0 -2,0M0,0L1,0L1,1Z')).toEqual({
    bounds: [-1, -1, 1, 1], pieces: [[0, 0, 1, 0, 1, 0, 0, 0], [0, 0, 1, 0, 0, 0, 0, 0], [1, 0, 1, 1, 0, 0, 0, 0], [1, 1, 0, 0, 0, 0, 0, 0]],
  })
  expect(gpuStroke('M1e-3,-.5L+1.0,1E-3')?.pieces[0]).toEqual([.001, -.5, 1, .001, 0, 0, 0, 0])
  expect(gpuStroke('M.5,.5L.5,.5')).toBeUndefined()
  expect(gpuStroke('M.5,.5Z')?.pieces).toHaveLength(0)
})

it('refuses incomplete, elliptical, curved, oversized and non-finite paths as a whole', () => {
  for (const d of ['M0,0L1,', 'M0,0L1,1Q2,2 3,3', 'M0,0a1,2 0 1,0 2,0a1,2 0 1,0 -2,0', 'M0,0a1,1 0 1,0 2,0', 'MNaN,0L1,1', 'M1e30,0L1,1'])
    expect(gpuStroke(d), d).toBeUndefined()
  expect(gpuStroke('M0,0' + Array.from({ length: 17 }, (_, i) => `L${i + 1},0`).join(''))).toBeUndefined()
})

it('shares geometry without merging paint order and rejects unsupported paint semantics', () => {
  const path = { d: 'M0,0L1,1', fade: null }
  const geometry = prepareGpuGeometry(scene(path, { ...path, opacity: .3, ink: '#88cabc' }))!
  expect(geometry.indices.size).toBe(1)
  const index = geometry.indices.get(path.d)!, offset = geometry.texture[index * 8 + 4] * 4
  expect([...geometry.texture.slice(offset, offset + 8)]).toEqual([0, 0, 1, 1, 0, 0, 0, 0])
  for (const extra of [{ fill: '#fff' }, { dash: [3, 5] }, { scalingStroke: true }, { ink: 'var(--unknown)' }, { opacity: 2 }])
    expect(prepareGpuGeometry(scene(path, { ...path, ...extra }))).toBeUndefined()
  const faded = { ...path, fade: { from: .5, to: 1 } }
  expect(prepareGpuGeometry(scene({ ...faded, ink: '#abc' }))).toBeUndefined()
  expect(prepareGpuGeometry(scene({ ...faded, ink: 'rgba(136,202,188,.4)' }))).toBeUndefined()
  expect(GpuPainter.geometry(scene(faded), 'rgba(136,202,188,.4)')).toBeUndefined()
  expect(GpuPainter.geometry(scene(faded), '#88cabc')).toBeDefined()
})

it('normalizes supported pigments while refusing unresolved or out-of-range colors', () => {
  expect(gpuColor('#abc')).toEqual([170 / 255, 187 / 255, 204 / 255, 1])
  expect(gpuColor('rgba(136, 202, 188, .4)')).toEqual([136 / 255, 202 / 255, 188 / 255, .4])
  expect(gpuColor('rgb(300,0,0)')).toBeUndefined()
  expect(gpuColor('var(--gold)')).toBeUndefined()
})
