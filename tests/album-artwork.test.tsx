import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { serialize } from '../src/core/save/save'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { albumArtwork, albumSnapshot, renderAlbumArtwork } from '../src/ui/album/artwork'
import { SigilVector } from '../src/ui/sigil/render'
import { expandedPaths } from '../src/ui/sigil/tile-plan'
import { nestedPattern } from './fixtures/nested-pattern'
import { paintInterval } from '../src/core/ink/pigment'
import { coloredBoundaryPaths, coloredPaths } from '../src/ui/sigil/inkDrawing'
import { PAINT_BOUNDARY, faceAt, fillArea, paintFaces, regionFill } from '../src/core/paint/areas'
import { editStroke } from '../src/core/paint/drawing'
import { SIGIL_APPEARANCE } from '../src/ui/sigil/appearance'

describe('album artwork framing', () => {
  it('includes the root pigment layers in the PNG worker plan without recoloring the source', () => {
    const plain = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .8 }).doc
    const doc = { ...plain, shapes: plain.shapes.map(s => paintInterval(s, .1, .7, { water: 3, wind: 1 })) }
    const before = JSON.stringify(doc), art = albumArtwork(doc, () => undefined)
    expect(art.plan.definitions[0].paths.filter(p => p.ink?.startsWith('rgb(')||p.ink==='var(--gold)')).toEqual(coloredPaths(doc.shapes[0]))
    expect(JSON.stringify(doc)).toBe(before)
  })
  it('includes root fills and boundary ink at exhibition opacity on both grounds', () => {
    const plain = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .7 }).doc
    const faces = paintFaces(plain), region = regionFill(faces, faceAt(faces, { x: 0, y: 0 })!)
    const doc = editStroke(fillArea(plain, region, 'wind', .3), [PAINT_BOUNDARY], [{ from: .1, to: .3 }], 'water')
    const dark = albumArtwork(doc, () => undefined).plan.definitions[0]
    const light = albumArtwork(doc, () => undefined, true).plan.definitions[0]
    expect(dark.areas).toHaveLength(1)
    expect(dark.areas![0]).toMatchObject({ color: '#9FD9C8', opacity: .3 })
    expect(light.areas![0].d).toBe(dark.areas![0].d)
    expect(light.areas![0].color).toBe(dark.areas![0].color)
    expect(light.areas![0].opacity).toBeGreaterThan(.3)
    for (const root of [dark, light]) {
      expect(root.areaOpacity).toBe(SIGIL_APPEARANCE.areaOpacity)
      expect(root.paths).toEqual(expect.arrayContaining(coloredBoundaryPaths(doc)))
    }
    expect(doc.areaPaint!.fills[0].strength).toBe(.3)
    const solid = fillArea(plain, region, 'wind', 1)
    const fullOnPaper = albumArtwork(solid, () => undefined, true).plan.definitions[0].areas
    expect(fullOnPaper).toEqual(albumArtwork(solid, () => undefined).plan.definitions[0].areas)
    expect(fullOnPaper![0]).toMatchObject({ color: '#9FD9C8', opacity: 1 })
  })
  it('keeps the full ray fade outside the ward, including an external ray origin', () => {
    let doc = addShape(emptyDoc(), 'ray', { x: 0, y: 0, a: 0 }).doc
    doc = addShape(doc, 'ray', { x: 1.3, y: 0, a: .1 }).doc
    const art = albumArtwork(doc, () => undefined), paths = art.plan.definitions[0].paths
    expect(paths[1].fade?.from).toBeCloseTo(1.1)
    expect(paths[1].fade?.to).toBeCloseTo(1.65)
    expect(paths[2].fade?.from).toBeCloseTo(1.6)
    expect(paths[2].fade?.to).toBeCloseTo(2.15)
    expect(art.frame.radius).toBeGreaterThan(2.15)
    const artwork = renderToStaticMarkup(<SigilVector doc={doc} frame={art.frame} nestedContent={null} />)
    expect(artwork).not.toContain('clip-path=')
    // Library thumbnails retain their established compact framing.
    expect(renderToStaticMarkup(<SigilVector doc={doc} nestedContent={null} />)).toContain('clip-path=')
  })

  it('fits finite off-centre geometry and large inscriptions without moving vertices', () => {
    const doc = { ...addShape(emptyDoc(), 'circle', { cx: 1.1, cy: -.3, r: .5 }).doc,
      ins: { text: 'LUMEN', offset: .25, size: 2.5 } }
    const before = JSON.stringify(doc), art = albumArtwork(doc, () => undefined)
    expect(art.frame.radius).toBeGreaterThan(Math.hypot(1.1, -.3) + .5)
    expect(art.frame.radius).toBeGreaterThan(1.112 + .25 + .06 * 2.5)
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('fits reflected and rotated nested drawings with a finite plan and stable identity', () => {
    const { g, id } = nestedPattern(2, true), saved = g.state.designs[id].doc
    const doc = { ...saved, shapes: saved.shapes.map((s, i) => i === 0 ? { ...s, p: { ...s.p, w: -1 } } : s) }
    const before = serialize(g.state), art = albumArtwork(doc, id => g.state.designs[id]?.doc)
    expect(serialize(g.state)).toBe(before)
    const defs = new Map(art.plan.definitions.map(d => [d.key, d]))
    for (const n of art.plan.roots) expect(art.frame.radius).toBeGreaterThan(Math.hypot(n.c.x, n.c.y) + Math.abs(n.r) * defs.get(n.ref)!.extent)
    expect(expandedPaths(art.plan, 50000)).toBeGreaterThan(1000)
    expect(art.plan.definitions.length).toBeLessThan(12)
    expect(albumArtwork(doc, key => g.state.designs[key]?.doc).identity).toBe(art.identity)
    g.saveDesign(g.state.designOrder[0], addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .3 }).doc)
    expect(albumArtwork(doc, key => g.state.designs[key]?.doc).identity).not.toBe(art.identity)
    expect(serialize(g.state)).not.toBe(before)
  })

  it('cancels a queued artwork and export before allocating browser resources', async () => {
    const art = albumArtwork(emptyDoc(), () => undefined), signal = AbortSignal.abort()
    await expect(renderAlbumArtwork(art, 512, new Map(), signal)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(albumSnapshot({ id: 'a1', did: 'd1', name: 'test', doc: art.doc, P: 1, sig: [], named: [], at: 0 }, art, new Map(), signal))
      .rejects.toMatchObject({ name: 'AbortError' })
  })
})
