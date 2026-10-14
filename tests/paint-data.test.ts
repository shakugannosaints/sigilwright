import { describe, expect, it } from 'vitest'
import '../src/content'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape, geometryDoc, sameDoc } from '../src/core/sigil/ops'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { paintInterval, paintCoverage, correspondingCoverage, validPaintBands } from '../src/core/paint/profile'
import { localPaintGeometry, measurePaint } from '../src/core/paint/geometry'
import { exportDesign, importDesign } from '../src/core/save/save'
import type { PaintBand } from '../src/core/paint/types'

const full: PaintBand[] = [{ from: 0, to: 1, color: 'fire', strength: 1 }]
const stroke = () => {
  const doc = addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: .5, y2: 0 }).doc
  return { ...doc, shapes: doc.shapes.map(s => ({ ...s, paint: full })) }
}
describe('permanent semantic coloring data and physical quota', () => {
  it('replaces a painted interval, retains both sides and allows free clearing', () => {
    const bands = paintInterval(full, .25, .75, 'water', .5)
    expect(paintCoverage(bands, 'fire')).toBe(.5)
    expect(paintCoverage(bands, 'water')).toBe(.25)
    expect(paintInterval(bands, 0, 1)).toEqual([])
    expect(validPaintBands([{ ...full[0], strength: 1e12 }])).toBe(false)
    expect(validPaintBands([...full, ...full])).toBe(false)
  })
  it('charges physical length, not editor primitive counts, and does not stack duplicates', () => {
    const single = stroke(), duplicate = { ...single, shapes: [...single.shapes, { ...single.shapes[0], id: 's2', seq: 2 }] }
    expect(measurePaint(single).used).toBeCloseTo(1)
    expect(measurePaint(duplicate).used).toBeCloseTo(1)
    const split = addShape(addShape(emptyDoc(), 'segment', { x1: -.5, y1: 0, x2: 0, y2: 0 }).doc,
      'segment', { x1: 0, y1: 0, x2: .5, y2: 0 }).doc
    split.shapes.forEach(s => s.paint = full)
    expect(measurePaint(split).used).toBeCloseTo(measurePaint(single).used)
  })
  it('counts guides, reference interfaces and every scaled reference body', () => {
    const leaf = stroke(); leaf.paint = { version: 1, bands: full }
    let parent = addShape(emptyDoc(), 'sub', { cx: -.3, cy: 0, r: .25, rot: 0, did: 1 }).doc
    parent = addShape(parent, 'sub', { cx: .3, cy: 0, r: .25, rot: 0, did: 1 }).doc
    expect(measurePaint(parent, () => leaf).used).toBeCloseTo((1 + 2 * Math.PI) * .5)
    expect(measurePaint({ ...leaf, shapes: leaf.shapes.map(s => ({ ...s, guide: true })) }).used).toBeCloseTo(1 + 2 * Math.PI)
    expect(measurePaint(parent).complete).toBe(false)
  })
  it('charges sphere area independently of tessellation and rejects surface fragments', () => {
    const doc = addSpatial(emptySpatialDoc(), 'sphere', { x: 0, y: 0, z: 0, r: .5 })
    doc.spatial.objects[0].paint = full
    expect(measurePaint(doc).used).toBeCloseTo(Math.PI / 2)
    expect(localPaintGeometry(doc).surface).toBeCloseTo(Math.PI / 2)
  })
  it('terminates finite cyclic references and does not grant each layer a new budget', () => {
    const cyclic = addShape(stroke(), 'sub', { cx: 0, cy: 0, r: .5, rot: 0, did: 1 }).doc
    expect(measurePaint(cyclic, () => cyclic, 3).used).toBeCloseTo(1 + .5 + .25 + .125)
  })
  it('compares actual angular profiles after rotation and reflection', () => {
    const a: PaintBand[] = [{ ...full[0], to: .25 }]
    const b: PaintBand[] = [{ ...full[0], from: .5, to: .75 }]
    expect(correspondingCoverage(a, b, 'fire', Math.PI)).toBeCloseTo(.25)
    expect(correspondingCoverage(a, b, 'fire')).toBe(0)
    expect(correspondingCoverage(a, [{ ...full[0], from: .75 }], 'fire', 0, true)).toBeCloseTo(.25)
  })
  it('keeps undo equality, drawing edits and old-format share codes lossless', () => {
    const original = stroke(); original.paint = { version: 1, bands: full }
    const unpainted = { ...original, paint: undefined, shapes: original.shapes.map(s => ({ ...s, paint: undefined })) }
    expect(sameDoc(original, unpainted)).toBe(false)
    expect(addShape(original, 'circle', { cx: 0, cy: 0, r: .25 }).doc.paint).toEqual(original.paint)
    const imported = importDesign(exportDesign('Color', original)).doc
    expect(imported.paint).toEqual(original.paint); expect(imported.shapes[0].paint).toEqual(full)
    expect(geometryDoc(original)).toEqual(geometryDoc(unpainted))
  })
})
