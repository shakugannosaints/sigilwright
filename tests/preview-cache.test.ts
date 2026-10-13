import { expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { canCachePackedPreview, currentPreviewContext, PreviewCache, previewKey, previewsFor } from '../src/ui/studio/previewCache'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { packPreview } from '../src/ui/studio/preview'

const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .5, rot: 0 }).doc
const analysis = analyze(doc, defaultContext())

it('uses exact geometry, self identity, context and referenced revision, independent of inscription text', () => {
  const key = previewKey(doc, 'ctx1', 'rev1', 'd1'), cache = new PreviewCache()
  cache.put(key, analysis)
  expect(cache.get(previewKey(structuredClone(doc), 'ctx1', 'rev1', 'd1'))).toBe(analysis)
  expect(cache.get(previewKey({ ...doc, ins: { text: 'ABC' } }, 'ctx1', 'rev1', 'd1'))).toBe(analysis)
  for (const mismatch of [previewKey(doc, 'ctx2', 'rev1', 'd1'), previewKey(doc, 'ctx1', 'rev2', 'd1'),
    previewKey(doc, 'ctx1', 'rev1', 'd2'), previewKey({ ...doc, shapes: [{ ...doc.shapes[0], guide: true }] }, 'ctx1', 'rev1', 'd1')])
    expect(cache.get(mismatch)).toBeUndefined()
})

it('keeps recent results bounded and rejects an oversized result without flushing useful previews', () => {
  const cache = new PreviewCache()
  for (const key of ['a', 'b', 'c', 'd']) cache.put(key, analysis)
  cache.get('a'); cache.put('e', analysis)
  expect(cache.get('b')).toBeUndefined()
  expect(cache.get('a')).toBe(analysis)
  cache.put('huge'.repeat(60_000), analysis)
  expect(cache.get('e')).toBe(analysis)
  expect(cache.get('huge'.repeat(60_000))).toBeUndefined()
})

it('isolates previews between games and never writes player state', () => {
  const first = new Game(), second = new Game(), before = JSON.stringify(first.state)
  previewsFor(first).put('same-key', analysis)
  expect(previewsFor(first).get('same-key')).toBe(analysis)
  expect(previewsFor(second).get('same-key')).toBeUndefined()
  expect(JSON.stringify(first.state)).toBe(before)
})

it('rejects late spatial replies immediately after a referenced edit, research change or owner replacement', () => {
  const g=new Game(),child=g.createDesign('planar',doc)
  const space=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:1,did:Number(child.slice(1))})
  const context=g.geometryContextKey(),references=g.referencedDesignKey(space)
  expect(currentPreviewContext(g,g,space,context,references)).toBe(true)
  expect(currentPreviewContext(g,new Game(),space,context,references)).toBe(false)
  g.saveDesign(child,addShape(emptyDoc(),'square',{cx:0,cy:0,R:.5,rot:0}).doc)
  expect(currentPreviewContext(g,g,space,context,references)).toBe(false)
  const freshRefs=g.referencedDesignKey(space)
  expect(currentPreviewContext(g,g,space,context,freshRefs)).toBe(true)
  g.state.research.push('r.dimension.entry');g.invalidate()
  expect(currentPreviewContext(g,g,space,context,freshRefs)).toBe(false)
})

it('rejects obsolete oversized packed replies before unpacking, with the same budget as the cache', () => {
  const big = { ...analysis, features: { ...analysis.features,
    points: Array.from({ length: 40_000 }, () => ({ p: { x: 0, y: 0 }, ids: ['s1', 's2'] })) } }
  for (const value of [analysis, big]) {
    const cache = new PreviewCache(), reply = packPreview(1, value)
    cache.put('key', value)
    expect(canCachePackedPreview('key', reply)).toBe(cache.get('key') === value)
  }
  expect(canCachePackedPreview('key', packPreview(1, big))).toBe(false)
  expect(canCachePackedPreview('key', packPreview(1, big), true)).toBe(true)
  const enormous = packPreview(1, analysis)
  enormous.points.offsets = new Uint32Array(250_001)
  expect(canCachePackedPreview('key', enormous, true)).toBe(false)
})
