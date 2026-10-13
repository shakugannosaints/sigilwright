import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, applyConstruct, cleanOverlaps, geometryDoc, insertShapes, renameShape, sameDoc, shareDoc, updateShape, withoutShapeNames } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { xfTranslate } from '../src/core/sigil/xf'
import { deserialize, exportDesign, importDesign, serialize } from '../src/core/save/save'
import { buildDesignPackage, exportDesignPackage, importDesignPackage } from '../src/core/save/designPackage'
import { previewKey, samePreviewGeometry } from '../src/ui/studio/previewCache'
import { coreLabels, relatedCoreIndices, studioSearchItems } from '../src/ui/studio/search'
import { codexSearchItems } from '../src/ui/codex/search'
import { searchItems } from '../src/ui/kit/PageSearch'

const triangle = () => addShape(emptyDoc(), 'tri', { cx: .2, cy: -.3, R: .4, rot: .2 }).doc

describe('primitive labels are persistent presentation metadata', () => {
  it('records a real editor change while retaining geometry, bindings and preview identity', () => {
    const doc = applyConstruct(triangle(), 's1', 'incircle').doc
    const named = renameShape(doc, doc.shapes[1].id, '  内切圆  ')
    expect(named.shapes[1].name).toBe('内切圆')
    expect(named.shapes[1].p).toBe(doc.shapes[1].p)
    expect(named.shapes[1].bind).toBe(doc.shapes[1].bind)
    expect(named.shapes[0]).toBe(doc.shapes[0])
    expect(sameDoc(doc, named)).toBe(false)
    expect(shareDoc(doc, named).shapes[1].name).toBe('内切圆')
    expect(previewKey(doc, 'ctx', 'refs')).toBe(previewKey(named, 'ctx', 'refs'))
    expect(samePreviewGeometry(doc, named)).toBe(true)
    expect(sameDoc(withoutShapeNames(doc), withoutShapeNames(named))).toBe(true)
    expect(geometryDoc({ ...named, ins: { text: 'ABC' } }).ins).toBeUndefined()
    expect(withoutShapeNames({ ...named, ins: { text: 'ABC' } }).ins?.text).toBe('ABC')
    expect(renameShape(named, named.shapes[1].id, '内切圆')).toBe(named)
    expect(renameShape(named, named.shapes[1].id, ' ').shapes[1].name).toBeUndefined()
    expect(Array.from(renameShape(doc, 's1', '星'.repeat(100)).shapes[0].name!)).toHaveLength(64)
  })
  it('retains names during copy, rotation and bound parameter updates', () => {
    const named = renameShape(triangle(), 's1', '主核')
    const copied = insertShapes(named, named.shapes, xfTranslate({ x: .1, y: .1 })).doc
    expect(copied.shapes[1].name).toBe('主核')
    const rotated = applyConstruct(named, 's1', 'rotate', { n: 5 }).doc
    expect(rotated.shapes.map(s => s.name)).toEqual(Array(5).fill('主核'))
    const updated = updateShape(rotated, 's1', { ...rotated.shapes[0].p, R: .45 })
    expect(updated.shapes.map(s => s.name)).toEqual(Array(5).fill('主核'))
    expect(cleanOverlaps({ ...named, shapes: [named.shapes[0], { ...named.shapes[0], id: 's2', seq: 2, name: '其他' }] }).doc.shapes).toHaveLength(1)
  })
  it('round-trips names in saves, old share codes and dependency packages', () => {
    const g = new Game(), doc = renameShape(triangle(), 's1', '主核'), id = g.createDesign('作品', doc)
    g.state.studioDraft = { name: '草稿', doc }
    const back = deserialize(serialize(g.state))
    expect(back.designs[id].doc.shapes[0].name).toBe('主核')
    expect(back.studioDraft!.doc.shapes[0].name).toBe('主核')
    expect(importDesign(exportDesign('作品', doc)).doc.shapes[0].name).toBe('主核')
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [id], '作品', 'design')))
    const receiving = new Game(), imported = receiving.importDesignBundle(bundle)
    expect(receiving.state.designs[imported.roots[0]].doc.shapes[0].name).toBe('主核')
    expect(importDesign(exportDesign('旧阵', triangle())).doc.shapes[0].name).toBeUndefined()
    const old = JSON.parse(serialize(g.state)); delete old.designs[id].doc.shapes[0].name
    expect(deserialize(JSON.stringify(old)).designs[id].doc.shapes[0].name).toBeUndefined()
  })
  it('leaves exact core scores, output, geometry, load and rule gates unchanged', () => {
    const ctx = defaultContext({ capacity: 100, wardTier: 6 }), doc = applyConstruct(triangle(), 's1', 'incircle').doc
    const score = (d: typeof doc) => {
      const a = analyze(d, ctx)
      return { cores: a.cores, output: a.output, factors: a.factors, load: a.load, eta: a.eta, total: a.total,
        lines: a.lines, unknown: a.unknown, pending: a.pending }
    }
    expect(score(renameShape(doc, 's1', '主核'))).toEqual(score(doc))
  })
})

describe('core correspondence and scoped search', () => {
  it('links cores formed by several segments to all their contributing primitives', () => {
    const vertices = R.primitives.must('tri').geom(triangle().shapes[0].p).vertices
    let doc = emptyDoc()
    vertices.forEach((p, i) => {
      const q = vertices[(i + 1) % 3]
      doc = addShape(doc, 'segment', { x1: p.x, y1: p.y, x2: q.x, y2: q.y }).doc
    })
    doc = renameShape(doc, 's1', '底边')
    const a = analyze(doc, defaultContext({ wardTier: 2 })), core = a.cores.find(c => c.core.shapeIds.length >= 3)!
    expect(core).toBeDefined()
    for (const id of core.core.shapeIds) expect(relatedCoreIndices(a, [id])).toContain(a.cores.indexOf(core))
    expect(relatedCoreIndices(a, ['missing'])).toEqual([])
    expect(coreLabels(core.core, new Map(doc.shapes.map(s => [s.id, s])))).toContain('底边 #1')
    const chooseShape = vi.fn(), chooseCore = vi.fn(), items = studioSearchItems(doc, a, chooseShape, chooseCore)
    const match = searchItems(items, '底边').find(i => i.id === `core:${core.core.id}`)!
    expect(chooseCore).not.toHaveBeenCalled()
    match.select(); expect(chooseCore).toHaveBeenCalledWith(core.core.id)
    searchItems(items, '底边 #１').find(i => i.id === 'shape:s1')!.select()
    expect(chooseShape).toHaveBeenCalledWith('s1')
  })
  it('matches multiple literal keywords, Unicode variants and primitive types', () => {
    const doc = renameShape(triangle(), 's1', 'My 主核'), a = analyze(doc, defaultContext())
    const items = studioSearchItems(doc, a, vi.fn(), vi.fn())
    expect(searchItems(items, 'ｍｙ #１').some(i => i.id === 'shape:s1')).toBe(true)
    expect(searchItems(items, 'tri').some(i => i.id === 'shape:s1')).toBe(true)
    expect(searchItems(items, '阵核1')[0].id).toBe(`core:${a.cores[0].core.id}`)
    expect(searchItems(items, 'my 缺词')).toEqual([])
    expect(searchItems(items, '[')).toEqual([])
    expect(searchItems(items, '  ')).toEqual([])
    const labels = [{ id: 'other', label: '阵核 2', detail: '图元 #3', select: vi.fn() }, { id: 'direct', label: '阵核 3', select: vi.fn() }]
    expect(searchItems(labels, '阵核 3').map(i => i.id)).toEqual(['direct', 'other'])
  })
  it('searches only revealed research and rules and never performs a purchase', () => {
    const g = new Game(), before = serialize(g.state), showResearch = vi.fn(), showRule = vi.fn()
    const analyze = vi.spyOn(g, 'analyzeDoc'), purchase = vi.spyOn(g, 'research')
    const research = codexSearchItems(g, 'research', showResearch, showRule)
    const ids = new Set(research.map(i => i.id))
    for (const r of R.research.all()) expect(ids.has(`research:${r.id}`)).toBe(!r.disabled && !r.retired && g.researchVisible(r.id))
    expect(ids.has('research:r.square')).toBe(true)
    expect(ids.has('research:r.d.width')).toBe(false)
    research.find(i => i.id === 'research:r.square')!.select(); expect(showResearch).toHaveBeenCalledWith('r.square')
    const rules = codexSearchItems(g, 'rules', showResearch, showRule)
    for (const r of R.rules.all()) expect(rules.some(i => i.id === `rule:${r.id}`), r.id).toBe(r.id !== 'ld.settle' && (r.discovery === 'start' || (g.state.rules[r.id] ?? 'unknown') !== 'unknown'))
    expect(rules.some(i => i.id === 'rule:core.square')).toBe(false)
    g.state.rules['core.square'] = 'aware'
    expect(codexSearchItems(g, 'rules', showResearch, showRule).some(i => i.id === 'rule:core.square')).toBe(true)
    g.state.rules['core.square'] = 'unknown'
    rules[0].select(); expect(showRule).toHaveBeenCalled()
    expect(purchase).not.toHaveBeenCalled(); expect(analyze).not.toHaveBeenCalled(); expect(serialize(g.state)).toBe(before)
  })
})
