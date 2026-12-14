import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { buildDesignPackage, designDependencies, exportDesignPackage, importDesignPackage, readDesignShare } from '../src/core/save/designPackage'
import { deserialize, exportDesign, serialize } from '../src/core/save/save'
import { joinSave, SavePartsBuilder } from '../src/core/save/parts'
import { applyReset } from '../src/core/economy/reset'
import { queryLibrary, groupLibrary, defaultLibraryQuery } from '../src/ui/blueprint/libraryQuery'
import Decimal from 'break_eternity.js'
import { R } from '../src/core/registry'

const circle = () => addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
function sub(children: string[]): SigilDoc {
  return children.reduce((doc, id) => addShape(doc, 'sub', { did: Number(id.slice(1)), cx: 0, cy: 0, r: .4, rot: .2 }).doc, emptyDoc())
}
function seed() {
  const g = new Game()
  const c = g.createDesign('最内层', circle())
  const b = g.createDesign('中层', sub([c]))
  const a = g.createDesign('主阵', sub([b, c, b]))
  return { g, a, b, c }
}

describe('library folders and dependency shares', () => {
  it.each([false, true])('keeps the initial folder through edits and reloads (unresolved=%s)', unresolved => {
    const g = new Game(), folder = g.createDesignFolder('收藏')
    const id = g.createDesign('新阵', circle(), undefined, unresolved, folder)
    expect(g.state.designs[id].folderId).toBe(folder)
    expect(g.saveDesign(id, circle(), '修改', unresolved)).toBe(true)
    expect(deserialize(serialize(g.state)).designs[id].folderId).toBe(folder)
  })

  it('moves and renames without changing geometry, references or saved order; deletes only the folder', () => {
    const { g, a, b } = seed(), doc = g.state.designs[a].doc, order = [...g.state.designOrder], key = g.designsKey()
    const f = g.createDesignFolder('套组')
    g.moveDesign(a, f); g.renameDesignFolder(f, '新套组')
    expect(g.state.designFolders[0].name).toBe('新套组')
    expect(g.state.designs[a].doc).toBe(doc)
    expect(g.designsKey()).toBe(key)
    expect(g.state.designOrder).toEqual(order)
    g.moveDesign(b, f); g.moveDesign(b)
    g.deleteDesignFolder(f)
    expect(g.state.designs[a].folderId).toBeUndefined()
    expect(g.state.designOrder).toEqual(order)
    expect(g.state.designFolders).toEqual([])
  })

  it('preserves the selected destination when resuming an unsaved drawing', () => {
    const g = new Game(), folderId = g.createDesignFolder('草稿目标')
    g.state.studioDraft = { name: '新阵', doc: circle(), folderId }
    const builder = new SavePartsBuilder()
    const first = builder.capture(g.state)
    expect(deserialize(serialize(g.state)).studioDraft?.folderId).toBe(folderId)
    g.state.studioDraft.folderId = ''
    const changed = builder.capture(g.state)
    expect(changed.records.draft).not.toEqual(first.records.draft)
    expect(deserialize(serialize(g.state)).studioDraft?.folderId).toBe('')
  })

  it('persists folder moves through incremental records and old-save migration', () => {
    const { g, a } = seed(), builder = new SavePartsBuilder(), first = builder.capture(g.state)
    const f = g.createDesignFolder('收藏'); g.moveDesign(a, f)
    const changed = builder.capture(g.state)
    expect(changed.records[`design:${a}`]).toContain(f)
    const back = deserialize(joinSave({ ...changed, seq: 1, records: { ...first.records, ...changed.records } })!)
    expect(back.designFolders).toEqual(g.state.designFolders)
    expect(back.designs[a].folderId).toBe(f)
    const old = JSON.parse(serialize(g.state)); delete old.designFolders
    expect(deserialize(JSON.stringify(old)).designs[a].folderId).toBeUndefined()
    expect(deserialize(JSON.stringify(old)).designFolders).toEqual([])
  })

  it('retains folders through all prestige layers', () => {
    const { g, a } = seed(), f = g.createDesignFolder('永久收藏'); g.moveDesign(a, f)
    for (const layer of ['reforge', 'ascend', 'unity'] as const) {
      applyReset(g.state, g.stats, layer)
      expect(g.state.designs[a].folderId).toBe(f)
      expect(g.state.designFolders).toHaveLength(1)
    }
  })

  it('collects recursive/shared dependencies exactly once and remaps IDs on import collisions', () => {
    const { g, a, b, c } = seed(), original = serialize(g.state)
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [a], '主阵', 'design')))
    expect(bundle.designs.map(d => d.name)).toEqual(['主阵', '中层', '最内层'])
    expect(bundle.roots).toEqual([1])
    const receiver = new Game()
    for (let i = 0; i < 7; i++) receiver.createDesign(`原有${i}`, circle())
    const localId = receiver.state.designOrder[0], local = receiver.state.designs[localId].doc
    const result = receiver.importDesignBundle(bundle)
    const root = receiver.state.designs[result.roots[0]]
    const dependencies = designDependencies(root.doc).map(did => receiver.state.designs[`d${did}`])
    expect(dependencies.map(d => d.name)).toEqual(['中层', '最内层'])
    expect(receiver.state.designs[`d${designDependencies(dependencies[0].doc)[0]}`]).toBe(dependencies[1])
    expect(root.doc.shapes[0].p.rot).toBe(.2)
    expect(receiver.state.designs[localId].doc).toBe(local)
    expect(result.count).toBe(3)
    expect(result.folderId).toBe(root.folderId)
    expect(dependencies[0].folderId).not.toBe(root.folderId)
    expect(serialize(g.state)).toBe(original)
    expect(g.state.designs[b].doc).toEqual(sub([c]))
  })

  it('shares every member of a folder and includes references from outside the folder', () => {
    const { g, a, b, c } = seed(), f = g.createDesignFolder('组合'); g.moveDesign(a, f); g.moveDesign(c, f)
    const roots = g.state.designOrder.filter(id => g.state.designs[id].folderId === f)
    const bundle = buildDesignPackage(g.state, roots, '组合', 'folder')
    expect(bundle.roots).toHaveLength(2)
    expect(bundle.designs).toHaveLength(3)
    const target = new Game(), installed = target.importDesignBundle(bundle)
    expect(installed.roots).toHaveLength(2)
    expect(installed.roots.every(id => target.state.designs[id].folderId === installed.folderId)).toBe(true)
    expect(target.state.designOrder.find(id => target.state.designs[id].name === g.state.designs[b].name)).toBeTruthy()
  })

  it('preserves actual recursive analysis and production under the same player capabilities', () => {
    const { g, a } = seed(), target = new Game()
    for (const game of [g, target]) {
      game.state.research.push('r.sub')
      game.state.upgrades['a.depth'] = 2
      game.invalidate('stats')
    }
    target.createDesign('已有阵图', circle())
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [a], '主阵', 'design')))
    const imported = target.importDesignBundle(bundle)
    expect(target.productionShape(imported.roots[0])).toEqual(g.productionShape(a))
  })

  it('preserves inscriptions, guides and construction bindings exactly', () => {
    const g = new Game(), doc = circle()
    doc.shapes.push({ id: 's2', seq: 2, prim: 'circle', p: { cx: 0, cy: 0, r: .6 }, guide: true, bind: { source: 's1', construct: 'concentric', args: { r: .6 } } })
    doc.nextSeq = 3; doc.ins = { text: '星', layout: 'ring', start: 12 }
    const id = g.createDesign('绑定阵', doc)
    const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [id], '绑定阵', 'design')))
    expect(bundle.designs[0].doc).toEqual(doc)
  })

  it('supports empty folder sharing and legacy codes', () => {
    const target = new Game(), empty = buildDesignPackage(target.state, [], '空文件夹', 'folder')
    expect(target.importDesignBundle(importDesignPackage(exportDesignPackage(empty))).count).toBe(0)
    expect(target.state.designFolders[0].name).toBe('空文件夹')
    const old = readDesignShare(exportDesign('旧图', circle()))
    expect('legacy' in old && old.legacy.name).toBe('旧图')
  })

  it('round-trips every registered primitive without rounding geometry and accepts the old spiral direction default', () => {
    const g = new Game(), child = g.createDesign('子阵', circle())
    for (const prim of R.primitives.all()) {
      const p = prim.create({ x: .123456789123, y: .234567891234 }, null, { defaultSize: .543219876543, variant: { did: Number(child.slice(1)) } })
      if (prim.id === 'spiral') delete p.w
      const doc = addShape(emptyDoc(), prim.id, p).doc
      const id = g.createDesign(prim.id, doc)
      const bundle = importDesignPackage(exportDesignPackage(buildDesignPackage(g.state, [id], prim.id, 'design')))
      const imported = bundle.designs.find(d => d.id === bundle.roots[0])!.doc
      expect(imported.shapes[0].p.cx ?? imported.shapes[0].p.x ?? imported.shapes[0].p.x1).toBe(p.cx ?? p.x ?? p.x1)
      expect(imported.shapes[0].p.r ?? imported.shapes[0].p.R).toBe(p.r ?? p.R)
    }
  })

  it('disambiguates repeated folder imports and preserves the selected name when renaming', () => {
    const target = new Game(), folder = buildDesignPackage(target.state, [], '收藏', 'folder')
    target.importDesignBundle(folder); target.importDesignBundle(folder)
    expect(target.state.designFolders.map(f => f.name)).toEqual(['收藏', '收藏 (2)'])
    const second = target.state.designFolders[1].id
    target.renameDesignFolder(second, '收藏 (2)')
    expect(target.state.designFolders[1].name).toBe('收藏 (2)')
  })

  it('rejects missing references and preserves finite cyclic graphs through import', () => {
    const { g, a, c } = seed()
    delete g.state.designs[c]
    expect(() => buildDesignPackage(g.state, [a], '缺失', 'design')).toThrow('missing')
    g.state.designs[a].doc = sub([a])
    const self = buildDesignPackage(g.state, [a], '自引用', 'design')
    expect(self.designs).toHaveLength(1)
    expect(self.designs[0].doc.shapes[0].p.did).toBe(self.designs[0].id)
    const { g: cyclic, a: root, c: child } = seed()
    cyclic.state.designs[child].doc = sub([root])
    const bundle = buildDesignPackage(cyclic.state, [root], '循环', 'design'), target = new Game()
    target.importDesignBundle(bundle)
    expect(Object.values(target.state.designs).every(d => d.doc.shapes.filter(s => s.prim === 'sub').every(s => target.state.designs[`d${s.p.did}`]))).toBe(true)
  })

  it('rejects invalid imports before changing any state', () => {
    const { g, a } = seed(), target = new Game()
    const valid = buildDesignPackage(g.state, [a], '组合', 'folder')
    const bads = [
      { ...valid, roots: [999] },
      { ...valid, designs: [...valid.designs, valid.designs[0]] },
      { ...valid, designs: valid.designs.slice(0, 2) },
      { ...valid, designs: valid.designs.map((d, i) => i ? d : { ...d, doc: sub(['d1']) }) },
      { ...valid, designs: valid.designs.map((d, i) => i ? d : { ...d, doc: { ...d.doc, shapes: [{ ...d.doc.shapes[0], prim: 'unknown' }] } }) },
    ]
    const before = serialize(target.state)
    for (const bad of bads) {
      expect(() => target.importDesignBundle(bad)).toThrow()
      expect(serialize(target.state)).toBe(before)
    }
  })

  it('combines folder groups with element/category filters and stable sorting without changing share roots', () => {
    const rows = [
      { design: { updated: 1, folderId: 'f1' }, id: 'a', rate: new Decimal(4), analysis: { kind: 'generator' as const, output: { fire: 1 } as never, m: 1 } },
      { design: { updated: 2, folderId: 'f2' }, id: 'outside', rate: new Decimal(100), analysis: { kind: 'generator' as const, output: { fire: 1 } as never, m: 1 } },
      { design: { updated: 3, folderId: 'f1' }, id: 'b', rate: new Decimal(8), analysis: { kind: 'generator' as const, output: { water: 1 } as never, m: 1 } },
      { design: { updated: 4 }, id: 'unfiled', rate: new Decimal(0), analysis: undefined },
    ]
    const folders = ['f1', 'f2', 'f3'].map(id => ({ id, name: id }))
    const scoped = groupLibrary(rows, folders, 'saved')[0].rows
    expect(queryLibrary(scoped, { ...defaultLibraryQuery(), sort: 'desc' }).map(x => x.id)).toEqual(['b', 'a'])
    expect(queryLibrary(scoped, { ...defaultLibraryQuery(), elements: ['fire'] }).map(x => x.id)).toEqual(['a'])
    const recent = groupLibrary(rows, folders, 'recent')
    expect(recent.map(group => group.rows.map(row => row.id))).toEqual([['unfiled'], ['b', 'a'], ['outside'], []])
    expect(scoped.map(x => x.id)).toEqual(['a', 'b'])
    expect(rows.map(row => row.id)).toEqual(['a', 'outside', 'b', 'unfiled'])
  })
})
