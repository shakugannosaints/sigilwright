import { describe, expect, it } from 'vitest'
import '../src/content'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { Game } from '../src/core/economy/game'
import { captureLey } from '../src/core/ley/presets'
import { distance, LEY_RADIUS, makeArc, onStroke } from '../src/core/ley/geometry'
import { exportLeyLayout, exportLeyLines, matchLeyLayout, readLeyShare } from '../src/core/ley/share'
import { deserialize, pack, serialize } from '../src/core/save/save'

const pos = { first: { x: -.4, y: 0 }, same: { x: .4, y: 0 }, amp: { x: 0, y: .3 } }
const roles = { first: 'generator', same: 'generator', amp: 'amplifier' } as const
const lines = [
  { id: 'private', a: pos.first, b: pos.same },
  { id: 'segment', a: pos.same, b: pos.amp, kind: 'segment' as const },
  makeArc('arc', { x: 0, y: 0 }, .3, 0, Math.PI / 2),
]
const share = readLeyShare(exportLeyLayout({ pos, lines }, roles, '方案甲'))
const node = (id: string, p = pos.same) => ({ id, ...p, gen: false })

describe('portable ley layouts', () => {
  it('preserves order, geometry and names, and keeps legacy drawings position-free', () => {
    expect(share.name).toBe('方案甲')
    expect(share.lines).toEqual(readLeyShare(exportLeyLines(lines)).lines)
    expect(readLeyShare(exportLeyLines(lines)).slots).toBeUndefined()
    const restored = matchLeyLayout(share.slots!, share.lines, ['amp', 'same', 'first'].map(id => node(id)), roles)
    expect(restored.pos).toEqual(pos)
    expect(restored.empty).toHaveLength(0)
    expect(restored.extra).toBe(0)
  })
  it('reserves exact matches first, ignores ID collisions of the wrong type and fills by role', () => {
    const result = matchLeyLayout(share.slots!, lines, ['same', 'first', 'other'].map(id => node(id)),
      { same: 'generator', first: 'amplifier', other: 'generator' })
    expect(result.pos).toEqual({ same: pos.same, first: pos.amp, other: pos.first })
  })
  it('reserves empty slots and keeps spare nodes clear of nodes and lines, including one already in a free place', () => {
    const free = { x: 0, y: -.72 }
    const result = matchLeyLayout(share.slots!, lines, [node('same'), node('b', pos.amp), node('c', free), node('d')],
      { same: 'generator', b: 'generator', c: 'generator', d: 'generator' })
    expect(result.empty).toEqual([pos.amp])
    expect(result.matched).toBe(2)
    expect(result.extra).toBe(2)
    expect(result.pos.c).toEqual(free)
    const p = result.pos.d
    expect(Math.hypot(p.x, p.y)).toBeLessThan(1)
    expect([...Object.values(pos), free].every(q => distance(q, p) >= 2 * LEY_RADIUS)).toBe(true)
    expect(lines.some(l => onStroke(l, p, LEY_RADIUS))).toBe(false)
    expect(matchLeyLayout(share.slots!, lines, [], {}).empty).toHaveLength(3)
  })
  it('captures resolved defaults and retains the stored role even after a node disappears', () => {
    const g = new Game()
    const design = g.createDesign('炎', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    g.setBlueprint({ nodes: [{ id: 'a', type: 'sigil', design, x: 0, y: 0 }], links: [] })
    const layout = captureLey(g.state.ley, g.leyPoints())
    expect(readLeyShare(exportLeyLayout(layout, g.leyRoles())).slots).toHaveLength(1)
    g.saveLeyPreset('旧图')
    expect(g.state.leyPresets[0].roles).toEqual({ a: 'generator' })
    g.removeNodes(['a'])
    expect(deserialize(serialize(g.state)).leyPresets[0].roles).toEqual({ a: 'generator' })
  })
  it('rejects malformed, duplicate, oversized and out-of-bounds slots and invalid lines', () => {
    const slot = share.slots![0]
    const encode = (slots: unknown, strokes: unknown = []) => pack('SWLP1.', JSON.stringify({ version: 1, name: '', slots, lines: strokes }))
    for (const slots of [null, [slot, slot], [{ ...slot, at: [2, 0] }], [{ ...slot, at: ['0', 0] }],
      [{ ...slot, id: '' }], [{ ...slot, role: 'bad' }], Array(513).fill(slot)])
      expect(() => readLeyShare(encode(slots))).toThrow()
    expect(() => readLeyShare(encode([], [{ a: [0, 0], b: [0, 0] }]))).toThrow()
  })
})
