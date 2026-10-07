import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { serialize } from '../src/core/save/save'
import { exportDesignPackage, importDesignPackage } from '../src/core/save/designPackage'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { captureShare } from '../src/ui/share/source'
import { artworkSvg, exportShareCode, exportSharePng, exportShareSvg, shareFilename, shareSvg } from '../src/ui/share/export'
import { cardLines, shareSize, shareStyle, SigilCard } from '../src/ui/share/presentation'
import { InscriptionRing, INS_BAND } from '../src/ui/sigil/InscriptionRing'

const circle = (r: number) => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r }).doc
function setup() {
  const g = new Game(), child = g.createDesign('子阵', circle(.4))
  let doc = addShape(circle(.8), 'sub', { did: +child.slice(1), cx: .2, cy: .1, r: .35, rot: .3, w: -1 }).doc
  doc = addShape(doc, 'ray', { x: 1.3, y: 0, a: .2 }).doc
  const id = g.createDesign('十二光芒', doc)
  g.state.album.push({ id: 'a1', did: id, name: '旧日之光', doc: structuredClone(doc), P: 123456, stage: 3, at: 12, sig: [], named: [] })
  return { g, id, child, doc }
}

describe('frozen artwork shares', () => {
  it('captures the collected root rather than the subsequently edited library design', () => {
    const { g, id, doc } = setup()
    g.saveDesign(id, circle(.2))
    const before = serialize(g.state), source = captureShare(g.state, { albumId: 'a1' })
    expect(source.name).toBe('旧日之光')
    expect(source.art.doc.shapes).toHaveLength(doc.shapes.length)
    expect(source.recognition).toEqual({ P: 123456, stage: 3 })
    expect(source.bundle.designs).toHaveLength(2)
    expect(serialize(g.state)).toBe(before)
    expect(captureShare(g.state, { designId: id }).art.doc.shapes).toHaveLength(1)
  })
  it('keeps a deleted original shareable and freezes dependencies before async export', () => {
    const { g, id, child, doc } = setup()
    delete g.state.designs[id]
    const source = captureShare(g.state, { albumId: 'a1' }), code = exportDesignPackage(source.bundle)
    expect(source.art.doc.shapes).toHaveLength(doc.shapes.length)
    g.state.designs[child].doc.shapes[0].p.r = .1
    expect(exportDesignPackage(source.bundle)).toBe(code)
    expect(source.bundle.designs[1].doc.shapes[0].p.r).toBe(.4)
    expect(importDesignPackage(code)).toEqual(source.bundle)
  })
  it('remaps self recursion to the collected root and keeps the drawing finite', () => {
    const { g, id } = setup()
    const original = g.state.album[0]
    original.doc = addShape(original.doc, 'sub', { did: +id.slice(1), cx: 0, cy: 0, r: .999, rot: 0 }).doc
    g.saveDesign(id, circle(.1))
    const source = captureShare(g.state, { albumId: original.id })
    expect(source.bundle.designs).toHaveLength(2)
    expect(source.art.doc.shapes.at(-1)!.p.did).toBe(source.bundle.roots[0])
    expect(source.art.plan.definitions.length).toBeLessThan(10)
    expect(source.art.nested.definitions.some(d => d.doc.shapes.some(s => s.prim === 'ray'))).toBe(true)
  })
  it('reports a missing child instead of silently sharing an incomplete document', () => {
    const { g, child } = setup(); delete g.state.designs[child]
    expect(() => captureShare(g.state, { albumId: 'a1' })).toThrowError('missing')
  })
  it('compresses a code that the ordinary package importer can read', async () => {
    const { g, id } = setup(), source = captureShare(g.state, { designId: id })
    expect(importDesignPackage(await exportShareCode(source.bundle))).toEqual(source.bundle)
  })
})

describe('portable artwork and cards', () => {
  it('scales exported inscription strokes with glyphs while retaining live screen-space strokes', () => {
    const { g, id } = setup()
    g.state.designs[id].doc.ins = { text: 'LUMEN', size: 1.3, layout: 'mirror' }
    const source = captureShare(g.state, { designId: id }), style = shareStyle(source.name), pixels = 1308
    const svg = artworkSvg(source.art, pixels, style), live = renderToStaticMarkup(<InscriptionRing spec={source.art.doc.ins!} stroke={2} />)
    expect(live).toContain('vector-effect="non-scaling-stroke"')
    expect(svg).not.toContain('vector-effect=')
    const ring = svg.slice(svg.indexOf('class="ins-ring"'))
    const glyph = [...ring.matchAll(/<path\b[^>]*>/g)].find(m => !m[0].includes('opacity="0.55"'))![0]
    const localStroke = Number(glyph.match(/stroke-width="([^"]+)"/)![1])
    const ppu = pixels / (2 * source.art.frame.radius), glyphScale = INS_BAND.h * 1.3 / 12
    expect(localStroke * ppu * glyphScale).toBeCloseTo(pixels / 640 * 1.6 * .9 * 1.05)
  })
  it('exports vector geometry, reflected shared children and full ray fades without raster images', () => {
    const { g, id } = setup(), source = captureShare(g.state, { designId: id }), style = shareStyle(source.name)
    const svg = artworkSvg(source.art, 2048, style)
    expect(svg).toContain('<path '); expect(svg).toContain('<use ')
    expect(svg).not.toContain('<image'); expect(svg).not.toContain('var(')
    expect(svg).toContain('scale(0.35 -0.35)')
    expect(Number(svg.match(/<radialGradient[^>]*\br="([^"]+)"/)?.[1])).toBeCloseTo(2.15)
    expect(source.art.frame.radius).toBeGreaterThan(2.15)
    const defIds = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
    expect(new Set(defIds).size).toBe(defIds.length)
    for (const m of svg.matchAll(/(?:href="#|url\(#)([^"\)]+)/g)) expect(defIds).toContain(m[1])
  })
  it('changes the background without changing source paths or importing artwork settings', () => {
    const { g, id } = setup(), source = captureShare(g.state, { designId: id }), style = shareStyle(source.name)
    const before = exportDesignPackage(source.bundle)
    expect(shareSvg(source, style)).toContain('fill="#0b0e1a"')
    expect(shareSvg(source, { ...style, transparent: true })).not.toContain('fill="#0b0e1a"')
    expect(shareSvg(source, { ...style, palette: 'paper' })).toContain('stroke="#755731"')
    expect(exportDesignPackage(source.bundle)).toBe(before)
  })
  it('uses one card layout for preview and export and escapes player text', () => {
    const { g } = setup(), source = captureShare(g.state, { albumId: 'a1' })
    const style = { ...shareStyle(source.name), layout: 'card' as const, title: '<script>alert(1)</script>', author: 'A&B', caption: '一束光，照亮自己的宇宙。' }
    const svg = shareSvg(source, style), preview = renderToStaticMarkup(<SigilCard source={source} style={style} artwork={<image x="48" y="180" width="654" height="654" href="data:image/png;base64,test" />} />)
    expect(svg).toContain('width="1500" height="2100" viewBox="0 0 750 1050"')
    expect(svg).toContain('&lt;script&gt;'); expect(svg).not.toContain('<script>')
    expect(svg).toContain('A&amp;B'); expect(svg).toContain('毕业 · P ')
    expect(svg).toContain('x="48" y="180"'); expect(svg).not.toContain('<image')
    expect(preview).toContain(style.caption); expect(svg).toContain(style.caption)
    expect(shareSize(style)).toEqual({ width: 1500, height: 2100, art: 1308 })
    expect(shareFilename(source, style, 'svg')).not.toMatch(/[<>:"/\\|?*]/)
  })
  it('bounds multiline descriptions and keeps Unicode text intact', () => {
    expect(cardLines('星🌟环'.repeat(40), 10, 3)).toHaveLength(3)
    expect(cardLines('星🌟环'.repeat(40), 10, 3).at(-1)).toMatch(/…$/)
    expect(cardLines('甲\n乙\r\n丙', 10, 3)).toEqual(['甲', '乙', '丙'])
    expect(cardLines('甲\u0001乙', 10, 1)).toEqual(['甲乙'])
    expect(cardLines('W'.repeat(32), 20, 2)).toEqual(['W'.repeat(20), 'W'.repeat(12)])
  })
  it('cancels all formats before allocating browser resources', async () => {
    const { g, id } = setup(), source = captureShare(g.state, { designId: id }), style = shareStyle(source.name), signal = AbortSignal.abort()
    await expect(exportShareCode(source.bundle, signal)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(exportShareSvg(source, style, signal)).rejects.toMatchObject({ name: 'AbortError' })
    await expect(exportSharePng(source, style, { href: '', span: 1, pixels: 2048 }, signal)).rejects.toMatchObject({ name: 'AbortError' })
  })
})
