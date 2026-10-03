import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { cleanLeyPresets, LEY_PRESET_LIMIT, restoreLey } from '../src/core/ley/presets'
import { deserialize, serialize } from '../src/core/save/save'
import { BAL } from '../src/content/economy/balance'

describe('named ley-layout presets', () => {
  it('recomputes node multipliers when a blueprint changes under identical ley coordinates', () => {
    const g = new Game()
    const ley = {pos:{a:{x:-.6,y:0},b:{x:0,y:0},c:{x:.6,y:0},next:{x:0,y:0}},
      lines:[{id:'line',a:{x:-.6,y:0},b:{x:.6,y:0}}]}
    const blueprint = (centre:string) => ({nodes:['a',centre,'c'].map(id=>({id,type:'splitter',x:0,y:0})),links:[]})
    g.setBlueprint(blueprint('b'));g.setLey(ley)
    expect(g.ley().mul.b).toBeGreaterThan(1)
    g.setBlueprint(blueprint('next'));g.setLey(ley)
    expect(g.ley().mul.b).toBeUndefined()
    expect(g.ley().mul.next).toBeGreaterThan(1)
    const restored = new Game(deserialize(serialize(g.state)))
    expect(g.ley().mul).toEqual(restored.ley().mul)
  })
  it('snapshots resolved positions and lines independently from subsequent edits', () => {
    const g = new Game()
    g.setLey({ pos: {}, lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] })
    const points = g.leyPoints(), id = g.saveLeyPreset('  原方案  ')!
    expect(g.state.leyPresets[0].name).toBe('原方案')
    expect(g.state.leyPresets[0].layout.pos.n1).toEqual({ x: points[0].x, y: points[0].y })
    g.state.ley.lines[0].a.x = -.1
    expect(g.state.leyPresets[0].layout.lines[0].a.x).toBe(-.6)
    const h = new Game(deserialize(serialize(g.state)))
    const restored = restoreLey(h.state.leyPresets[0], h.leyPoints())
    h.setLey(restored.layout)
    expect(h.state.ley.lines[0].a.x).toBe(-.6)
    h.state.ley.lines[0].a.x = 0
    expect(h.state.leyPresets[0].layout.lines[0].a.x).toBe(-.6)
    expect(h.saveLeyPreset('替换方案', id)).toBe(id)
    expect(h.state.leyPresets).toHaveLength(1)
    h.removeLeyPreset(id)
    expect(h.state.leyPresets).toEqual([])
  })
  it('skips deleted node IDs, preserves newly added nodes and never remaps by index', () => {
    const g = new Game(), removed = g.addNode('condenser', 0, 0)!
    g.setLey({ pos: { n1: { x: 0, y: 0 }, [removed]: { x: -.6, y: 0 } }, lines: [] })
    g.saveLeyPreset('旧拓扑')
    g.removeNodes([removed])
    const added = g.addNode('condenser', 10, 10)!
    g.setLey({ pos: { n1: { x: .4, y: .2 }, [added]: { x: .3, y: .4 } }, lines: [] })
    const restored = restoreLey(g.state.leyPresets[0], g.leyPoints())
    expect(restored.missing).toBe(1); expect(restored.added).toBe(1)
    expect(restored.layout.pos).toEqual({ n1: { x: 0, y: 0 }, [added]: { x: .3, y: .4 } })
  })
  it('defaults old saves, rejects damaged optional presets, and bounds named snapshots', () => {
    const raw = JSON.parse(serialize(new Game().state)); delete raw.leyPresets
    expect(deserialize(JSON.stringify(raw)).leyPresets).toEqual([])
    const g = new Game()
    expect(g.saveLeyPreset(' ')).toBeNull()
    for (let i = 0; i < LEY_PRESET_LIMIT; i++) expect(g.saveLeyPreset(String(i))).toBeTruthy()
    expect(g.saveLeyPreset('满了')).toBeNull()
    expect(g.saveLeyPreset('更新', g.state.leyPresets[0].id)).toBeTruthy()
    const p = g.state.leyPresets[0]
    expect(cleanLeyPresets([null, { ...p, layout: { pos: { n1: { x: NaN, y: 0 } }, lines: [] } }, p, p])).toEqual([p])
    g.state.res.mana = g.state.res.mana.add(BAL.reforge.firstThreshold); g.state.run.manaTotal = g.state.run.manaTotal.add(BAL.reforge.firstThreshold)
    expect(g.reforge().gt(0)).toBe(true)
    expect(g.state.leyPresets).toHaveLength(LEY_PRESET_LIMIT)
  })
})
