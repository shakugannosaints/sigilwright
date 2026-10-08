import { describe, expect, it } from 'vitest'
import { placeLabels } from '../src/ui/ley/labels'

describe('ley label placement', () => {
  it('puts a lone label below its node', () => {
    const r = placeLabels([{ id: 'a', x: 0, y: 0 }], ['a'])
    expect(r.a.side).toBe('below')
  })
  it('moves a label above when another node sits right below', () => {
    const r = placeLabels([{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0, y: 0.1 }], ['a'])
    expect(r.a.side).toBe('above')
  })
  it('keeps two neighbouring labels from overlapping each other', () => {
    const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0.06, y: 0 }]
    const r = placeLabels(nodes, ['a', 'b'])
    const boxes = nodes.map(n => ({ x: n.x + r[n.id].dx, y: n.y + r[n.id].dy }))
    const apart = Math.abs(boxes[0].x - boxes[1].x) >= 0.13 || Math.abs(boxes[0].y - boxes[1].y) >= 0.042
    expect(apart).toBe(true)
  })
  it('reserves the larger text box at 150% without moving ley nodes', () => {
    const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 0.15, y: 0 }]
    const original = structuredClone(nodes)
    const base = placeLabels(nodes, ['a', 'b'])
    expect(base.a.side).toBe('below')
    expect(base.b.side).toBe('below')
    const large = placeLabels(nodes, ['a', 'b'], 1.5)
    const boxes = nodes.map(n => ({ x: n.x + large[n.id].dx, y: n.y + large[n.id].dy }))
    expect(Math.abs(boxes[0].x - boxes[1].x) >= 0.13 * 1.5 || Math.abs(boxes[0].y - boxes[1].y) >= 0.042 * 1.5).toBe(true)
    expect(nodes).toEqual(original)
  })
  it('labels every requested node that exists', () => {
    const nodes = Array.from({ length: 9 }, (_, i) => ({ id: `n${i}`, x: (i % 3) * 0.12, y: Math.floor(i / 3) * 0.12 }))
    const r = placeLabels(nodes, [...nodes.map(n => n.id), 'ghost'])
    expect(Object.keys(r).sort()).toEqual(nodes.map(n => n.id).sort())
  })
})
