import { expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { deserialize, serialize } from '../src/core/save/save'

function setup() {
  const g = new Game()
  g.state.ward = 5; g.state.research = ['r.ley']; g.state.upgrades['u.slots'] = 3
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.invalidate()
  const tri = g.createDesign('tri', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
  const circle = g.createDesign('circle', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .4 }).doc)
  g.setBlueprint({ nodes: [0, 1, 2].map(i => ({ id: `n${i + 1}`, type: 'sigil', x: 0, y: 0, design: tri })), links: [] })
  g.setLey({ pos: { n1: { x: -.5, y: 0 }, n2: { x: 0, y: 0 }, n3: { x: .5, y: 0 } },
    lines: [{ id: 'line', a: { x: -.8, y: 0 }, b: { x: .8, y: 0 } }] })
  return { g, tri, circle }
}

const changes: Record<string, (s: ReturnType<typeof setup>) => void> = {
  position: ({ g }) => { g.state.ley.pos.n2.y = .5 },
  lines: ({ g }) => { g.state.ley.lines = [] },
  disabled: ({ g }) => { g.state.blueprint.nodes[0].cfg = { disabled: 1 } },
  held: ({ g }) => { g.state.blueprint.nodes[0].cfg = { solveHeld: 1 } },
  kind: ({ g, circle }) => { g.state.blueprint.nodes[0].design = circle },
  slots: ({ g }) => { g.state.upgrades['u.slots'] = 0 },
  drawing: ({ g, tri, circle }) => { g.saveDesign(tri, g.state.designs[circle].doc) },
  unresolved: ({ g, tri }) => { g.state.designs[tri].unresolved = true },
  collection: ({ g }) => { g.state.flags[`ley.${R.leyNamed.all()[0].id}`] = 1 },
  research: ({ g }) => { g.state.research.push('r.ley2') },
}
for (const [name, mutate] of Object.entries(changes)) it(`refreshes ley after ${name} changes, matching a cold solve`, () => {
  const s = setup(), before = s.g.ley()
  mutate(s); s.g.invalidate()
  const after = s.g.ley()
  expect(after).not.toBe(before)
  expect(after).toEqual(new Game(deserialize(serialize(s.g.state))).ley())
})

it('retains ley after income changes and ordinary invalidation without traversing drawings', () => {
  const { g } = setup(), before = g.ley(), points = vi.spyOn(g, 'leyPoints')
  g.state.res.mana = g.state.res.mana.add(1000); g.invalidate('flow')
  expect(g.ley()).toBe(before)
  g.invalidate()
  expect(g.ley()).toBe(before)
  expect(points).not.toHaveBeenCalled()
})

it('rechecks node roles after the library is replaced, even with reused IDs and revisions', () => {
  const { g } = setup(), before = g.ley(), points = vi.spyOn(g, 'leyPoints')
  const replacement = deserialize(serialize(g.state))
  g.state = replacement; g.invalidate()
  expect(g.ley()).not.toBe(before)
  expect(points).toHaveBeenCalledOnce()
  expect(g.ley()).toEqual(new Game(deserialize(serialize(g.state))).ley())
})
