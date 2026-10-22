import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { newState } from '../src/core/economy/state'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'

const drawing = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const references = (...ids: string[]) => ids.reduce((doc, id, i) => addShape(doc, 'sub', { did: Number(id.slice(1)), cx: i * .2, cy: 0, r: .2, rot: 0 }).doc, emptyDoc())

describe('library batch deletion', () => {
  it('removes the selected designs and their instances together, preserving other drawings and references', () => {
    const g = new Game(), a = g.createDesign('甲', drawing()), b = g.createDesign('乙', drawing())
    const parent = g.createDesign('母阵', references(a, a, b)), keep = g.createDesign('保留', drawing())
    const parentDoc = g.state.designs[parent].doc
    const folder = g.createDesignFolder('收藏'); g.moveDesign(a, folder); g.moveDesign(keep, folder)
    g.state.blueprint.nodes.push(
      { id: 'a1', type: 'sigil', design: a, x: 0, y: 0 },
      { id: 'a2', type: 'sigil', design: a, x: 0, y: 100 },
      { id: 'b', type: 'sigil', design: b, x: 0, y: 200 },
      { id: 'keep', type: 'sigil', design: keep, x: 0, y: 300 },
    )
    g.state.blueprint.nodes[0].design = b
    g.state.blueprint.links.push(...['a1', 'a2', 'b', 'keep'].map(id => ({ id: `wire-${id}`, from: id, fromPort: 'fire', to: 'n1', toPort: 'in' })))
    g.analysisFor(a); g.analysisFor(b)
    let graphChanges = 0
    g.bus.on('blueprint:change', () => {
      graphChanges++
      expect(g.state.designs[a]).toBeUndefined(); expect(g.state.designs[b]).toBeUndefined()
      expect(g.state.blueprint.nodes.some(n => n.design === a || n.design === b)).toBe(false)
    })
    expect(g.deleteDesigns([a, b])).toBe(true)
    expect(graphChanges).toBe(1)
    expect(g.state.designOrder).toEqual([parent, keep])
    expect(g.state.designs[parent].doc).toBe(parentDoc)
    expect(g.state.blueprint.nodes.map(n => n.id)).toEqual(['n1', 'keep'])
    expect(g.state.blueprint.nodes[0].design).toBeUndefined()
    expect(g.state.blueprint.links.map(l => l.id)).toEqual(['wire-keep'])
    expect(g.state.designFolders).toEqual([{ id: folder, name: '收藏' }])
    const restored = new Game(deserialize(serialize(g.state)))
    expect(restored.state.designOrder).toEqual([parent, keep])
    expect(restored.state.designs[parent].doc).toEqual(parentDoc)
    expect(restored.state.designs[keep].folderId).toBe(folder)
  })

  it('deduplicates remaining parent designs and counts only references into the deletion set', () => {
    const g = new Game(), a = g.createDesign('甲', drawing()), b = g.createDesign('乙', references(a))
    const parent = g.createDesign('母阵', references(a, a, b)), other = g.createDesign('旁系', references(parent))
    expect(g.designDependents([a, b, a])).toEqual([{ id: parent, name: '母阵', count: 3 }])
    expect(g.designDependents(a)).toEqual([{ id: b, name: '乙', count: 1 }, { id: parent, name: '母阵', count: 2 }])
    expect(g.designDependents([a, b, parent, other])).toEqual([])
  })

  it('records one operation with unique design actions and ignores already missing targets', () => {
    const g = new Game(newState(1000, 'speedrun'))
    const a = g.createDesign('甲', drawing()), b = g.createDesign('乙', drawing())
    const before = g.state.speedrun!.steps.length
    expect(g.deleteDesigns([a, a, 'missing', b])).toBe(true)
    expect(g.state.speedrun!.steps).toHaveLength(before + 1)
    expect(g.state.speedrun!.steps.at(-1)!.actions).toEqual([
      { type: 'design-delete', data: { id: a, name: '甲' } },
      { type: 'design-delete', data: { id: b, name: '乙' } },
    ])
    expect(g.deleteDesigns([])).toBe(false)
    expect(g.deleteDesigns([a, b])).toBe(false)
    expect(g.deleteDesign(a)).toBe(false)
    expect(g.state.speedrun!.steps).toHaveLength(before + 1)
  })
})
