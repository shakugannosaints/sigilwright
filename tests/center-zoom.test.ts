import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { importDesign } from '../src/core/save/save'
import { R } from '../src/core/registry'
import { FadedPath, rayMaskRegion, rayFadeRange, STUDIO_RAY_FADE } from '../src/ui/sigil/render'

describe('reported central zoom drawing', () => {
  const original = importDesign(readFileSync(new URL('./fixtures/center-zoom-code.txt', import.meta.url), 'utf8'))
  it('retains the reported geometry while eliminating opaque ray masks at central zoom', () => {
    expect(original.doc.shapes).toHaveLength(136)
    const snapshot = JSON.stringify(original)
    let rays = 0
    for (const shape of original.doc.shapes) {
      const curves = R.primitives.must(shape.prim).geom(shape.p).curves
      if (!curves.some(c => c.t === 'ray')) continue
      rays++
      const full = renderToStaticMarkup(createElement(FadedPath, { curves }))
      const center = renderToStaticMarkup(createElement(FadedPath, { curves, viewport: { x: -.2, y: -.15, width: .4, height: .3 } }))
      expect(full).toContain('<mask')
      expect(center).not.toContain('<mask')
      expect(center.match(/ d="([^"]+)"/)?.[1]).toEqual(full.match(/<path d="([^"]+)"/)?.[1])
    }
    expect(rays).toBe(24)
    expect(JSON.stringify(original)).toBe(snapshot)
  })
  it('retains fade at the boundary and clips only its offscreen buffer', () => {
    const range = { from: 1.1, to: 1.65 }, view = { x: .9, y: -.1, width: .6, height: .2 }
    expect(rayMaskRegion(range, view)).toEqual(view)
    expect(rayMaskRegion(range, { x: -.2, y: -.2, width: .4, height: .4 })).toBeNull()
    expect(rayMaskRegion(range)).toEqual({ x: -8, y: -8, width: 16, height: 16 })
    const curves = [{ t: 'ray' as const, o: { x: 0, y: 0 }, d: { x: 1, y: 0 } }]
    const svg = renderToStaticMarkup(createElement(FadedPath, { curves, viewport: view }))
    expect(svg).toContain('<mask')
    expect(svg).toContain('x="0.9"')
    expect(svg).toContain('width="0.6"')
    expect(svg).toContain('stop-opacity="0.45"')
  })
  it('checks all corners including panned views and rays originating outside the ward', () => {
    const range = rayFadeRange([{ t: 'ray', o: { x: 3, y: 0 }, d: { x: 1, y: 0 } }], STUDIO_RAY_FADE)!
    expect(rayMaskRegion(range, { x: 2.9, y: -.1, width: .2, height: .2 })).toBeNull()
    expect(rayMaskRegion(range, { x: 3, y: 0, width: 1, height: .2 })).not.toBeNull()
    expect(rayMaskRegion({ from: 1, to: 2 }, { x: -.8, y: -.8, width: 1.6, height: 1.6 })).not.toBeNull()
    expect(rayMaskRegion({ from: 1, to: 2 }, { x: 20, y: 20, width: 1, height: 1 })).toMatchObject({ width: 0, height: 0 })
    expect(rayMaskRegion({ from: 30, to: 31 }, { x: 20, y: 20, width: 1, height: 1 })).toMatchObject({ width: 0, height: 0 })
  })
})
