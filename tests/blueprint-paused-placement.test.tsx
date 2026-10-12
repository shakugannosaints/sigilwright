import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { game } from '../src/ui/runtime'
import { Library } from '../src/ui/blueprint/panels'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state
afterEach(() => { game.state = previous; game.invalidate(); vi.restoreAllMocks() })
afterAll(() => vi.unstubAllGlobals())

it('offers paused drawings for inert placement when all active slots are occupied', () => {
  game.state = new Game().state; game.invalidate()
  const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
  const live = game.createDesign('live', doc), paused = game.createDesign('paused', doc, undefined, true)
  game.addNode('sigil', 0, 0, live)
  expect(game.canAddNode('sigil')).toBe(false)
  const geometry = vi.spyOn(game as unknown as { geometryAnalysis: () => unknown }, 'geometryAnalysis')
  const html = renderToStaticMarkup(<Library onPlace={() => undefined} />)
  const row = html.slice(html.indexOf('data-search-title="paused"'))
  const placeButton = row.match(/class="lib-acts">.*?(<button\b[^>]*>)/)?.[1]
  expect(placeButton).toBeDefined(); expect(placeButton).not.toContain('disabled')
  expect(geometry).not.toHaveBeenCalled()
  const node = game.addNode('sigil', 0, 0, paused)
  expect(node).toBeTruthy()
  expect(game.slotsUsed()).toBe(1)
  expect(game.state.blueprint.nodes.find(n => n.id === node)?.cfg).toMatchObject({ disabled: 1, solveHeld: 1 })
})
