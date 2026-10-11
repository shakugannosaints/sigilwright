import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { importSave, serialize } from '../src/core/save/save'
import type { ShapeDef, SigilDoc } from '../src/core/sigil/types'
import { buildNestedDrawing } from '../src/ui/sigil/nested'
import { NestedBitmapContents, SigilThumb, packNestedPaint, setDesignLookup } from '../src/ui/sigil/render'
import { paintInterval, pigmentRGB } from '../src/core/ink/pigment'
import { coloredPaths, InkOverlay, pigmentAppearance } from '../src/ui/sigil/inkDrawing'

const circle = (id: string): ShapeDef => ({ id, seq: 1, prim: 'circle', p: { cx: 0, cy: 0, r: 0.8 } })
const sub = (id: string, did: number, rot = 0): ShapeDef => ({ id, seq: 2, prim: 'sub', p: { cx: 0, cy: 0, r: 0.3, rot, did } })
const doc = (shapes: ShapeDef[]): SigilDoc => ({ shapes, nextSeq: shapes.length + 1 })

afterEach(() => setDesignLookup(() => undefined))

describe('nested drawing', () => {
  it('retains actual pigment colors in thumbnails, child definitions and worker paint paths', () => {
    const painted = doc([paintInterval(circle('painted'), .1, .3, { fire: 2, water: 1 })])
    const serialized = JSON.stringify(painted)
    const color = pigmentAppearance(pigmentRGB({ fire: 2, water: 1 })).body
    setDesignLookup(id => id === 'd1' ? painted : undefined)
    expect(renderToStaticMarkup(createElement(SigilThumb, { doc: painted }))).toContain(`stroke="${color}"`)
    const parent = doc([sub('child', 1)])
    expect(renderToStaticMarkup(createElement(SigilThumb, { doc: parent }))).toContain(`stroke="${color}"`)
    const plan = packNestedPaint(buildNestedDrawing(parent.shapes, id => id === 'd1' ? painted : undefined))
    expect(plan.definitions.flatMap(d => d.paths).some(p => p.ink === color && p.d.includes(' A'))).toBe(true)
    const layers = coloredPaths(painted.shapes[0])
    const svg = renderToStaticMarkup(createElement(InkOverlay, { doc: painted }))
    for (const path of layers) expect(svg).toContain(`stroke="${path.ink}" stroke-opacity="${path.opacity}" stroke-width="${path.width}"`)
    const nestedInk = plan.definitions[0].paths.filter(p => p.ink)
    expect(nestedInk).toEqual(layers.map(p => ({ ...p, relativeStyle: true })))
    expect(JSON.stringify(painted)).toBe(serialized)
  })
  it('does not paint references, guides, or zero-opacity overlays as colored surfaces', () => {
    const painted = paintInterval(circle('painted'), .1, .3, { fire: 2 })
    expect(coloredPaths({ ...painted, guide: true })).toEqual([])
    expect(coloredPaths({ ...sub('child', 1), ink: painted.ink })).toEqual([])
    const hidden = renderToStaticMarkup(createElement(InkOverlay, { doc: doc([painted]), shapeOpacity: () => 0 }))
    expect(hidden).not.toContain('<path')
  })
  it('shows a self-reference equally in thumbnails and named or unsaved editors', () => {
    const self = doc([circle('body'), sub('self', 1)])
    setDesignLookup(id => id === 'd1' ? self : undefined)
    const thumbnail = renderToStaticMarkup(createElement(SigilThumb, { doc: self }))
    for (const selfId of ['d1', undefined]) {
      const editor = renderToStaticMarkup(createElement(NestedBitmapContents, { shapes: self.shapes, selfId, ppu: 100 }))
      expect((editor.match(/<use /g) ?? []).length).toBe(1)
      expect((editor.match(/<use /g) ?? []).length).toBe((thumbnail.match(/<use /g) ?? []).length)
      expect(editor).toContain('scale(0.3 0.3)')
      expect(editor).toContain('a0.8,0.8')
    }
  })

  it('gives saved editors the same depth budget as thumbnails for external chains', () => {
    const docs = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`d${i + 1}`, doc([
      circle(`body${i}`), sub(`next${i}`, i + 2),
    ])]))
    setDesignLookup(id => docs[id])
    const root = docs.d1
    const thumbnail = renderToStaticMarkup(createElement(SigilThumb, { doc: root }))
    const editor = renderToStaticMarkup(createElement(NestedBitmapContents, { shapes: root.shapes, selfId: 'd1', ppu: 100 }))
    expect((editor.match(/<use /g) ?? []).length).toBe(4)
    expect((editor.match(/<use /g) ?? []).length).toBe((thumbnail.match(/<use /g) ?? []).length)
    expect((editor.match(/<path/g) ?? []).length).toBe(8)
  })

  it('keeps repeated cyclic embeddings small while preserving every instance', () => {
    const docs: Record<string, SigilDoc> = {
      d1: doc([circle('a'), ...Array.from({ length: 12 }, (_, i) => sub(`a${i}`, 2, i * Math.PI / 6))]),
      d2: doc([circle('b'), ...Array.from({ length: 12 }, (_, i) => sub(`b${i}`, 1))]),
    }
    const lookup = (id: string) => docs[id]
    const plan = buildNestedDrawing(docs.d1.shapes, lookup)
    expect(plan.roots).toHaveLength(12)
    expect(plan.definitions).toHaveLength(2)
    expect(plan.definitions[0].children).toHaveLength(12)
    expect(plan.definitions[1].children).toHaveLength(0)
    expect(new Set(plan.roots.map(r => r.rot)).size).toBe(12)

    setDesignLookup(lookup)
    const svg = renderToStaticMarkup(createElement(SigilThumb, { doc: docs.d1, size: 78 }))
    expect((svg.match(/<path/g) ?? []).length).toBeLessThan(100)
    expect((svg.match(/<use /g) ?? []).length).toBe(24)
    const ids = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1]))
    for (const ref of svg.matchAll(/ href="#([^"]+)"/g)) expect(ids.has(ref[1])).toBe(true)
  })

  it('retains depth fading, guide filtering and the existing drawing depth limit', () => {
    const docs = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`d${i + 1}`, doc([
      circle(`c${i}`), { ...circle(`guide${i}`), guide: true }, sub(`n${i}`, i + 2),
    ])]))
    const plan = buildNestedDrawing([sub('root', 1)], id => docs[id])
    expect(plan.definitions.map(d => d.depth)).toEqual([0, 1, 2, 3])
    expect(plan.definitions.at(-1)?.children).toHaveLength(0)
    setDesignLookup(id => docs[id])
    const svg = renderToStaticMarkup(createElement(SigilThumb, { doc: doc([sub('root', 1)]) }))
    expect((svg.match(/<path/g) ?? []).length).toBe(9)
    expect(svg).toContain('stroke-opacity="0.5"')
    expect(svg).toContain('stroke-opacity="0.4"')
  })

  it('refreshes embedded geometry after a child document changes', () => {
    const docs: Record<string, SigilDoc> = { d1: doc([circle('old')]) }
    const parent = doc([sub('root', 1)])
    setDesignLookup(id => docs[id])
    const before = renderToStaticMarkup(createElement(SigilThumb, { doc: parent }))
    docs.d1 = doc([circle('new'), { ...circle('extra'), p: { cx: 0.2, cy: 0, r: 0.2 } }])
    const after = renderToStaticMarkup(createElement(SigilThumb, { doc: parent }))
    expect((after.match(/<path/g) ?? []).length).toBe((before.match(/<path/g) ?? []).length + 1)
  })
})

it.runIf(!!process.env.SW_LOADING_SAVE)('loads and renders the reported save without changing its progress', () => {
  const g = new Game(importSave(readFileSync(process.env.SW_LOADING_SAVE!, 'utf8')))
  setDesignLookup(id => g.state.designs[id]?.doc)
  const before = serialize(g.state)
  for (const id of g.state.designOrder) {
    const d = g.state.designs[id]
    const svg = renderToStaticMarkup(createElement(SigilThumb, { doc: d.doc, analysis: g.analysisFor(id), size: 78 }))
    expect((svg.match(/<path/g) ?? []).length).toBeLessThan(2000)
  }
  expect(serialize(g.state)).toBe(before)
  g.tick(0.1)
  g.simulate(3600)
  expect(g.state.life.playTime).toBeGreaterThan(JSON.parse(before).life.playTime)
}, 30000)
