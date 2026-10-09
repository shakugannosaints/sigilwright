import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { ResearchTree, RuleCards } from '../src/ui/codex/Codex'
import { Calculations } from '../src/ui/codex/Calculations'
import { CALCULATION_TERMS } from '../src/ui/kit/calculations'
import { game } from '../src/ui/runtime'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
afterAll(() => vi.unstubAllGlobals())
const previous = game.state
afterEach(() => { game.state = previous; game.invalidate() })
const tree = (picked?: string, onlyReady = false) => renderToStaticMarkup(<ResearchTree onlyReady={onlyReady} fresh={new Set()} onPick={() => undefined} picked={picked} />)

it('shows the first research at the start of the connected tree, even before it is affordable', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const html = tree()
  expect(html).toContain('data-guide="res-r.square"')
  expect(html).toContain('cx-links')
  expect(html).toMatch(/data-guide="res-r.square"[^>]*left:0;top:30px/)
  expect(html).toContain('data-guide="res-r.hex"')
})

it('highlights available research while retaining prerequisites and selected completed research', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.square')
  game.invalidate()
  expect(tree(undefined, true)).toMatch(/data-guide="res-r.square"[^>]*class="[^"]*muted/)
  expect(tree('r.square', true)).toMatch(/data-guide="res-r.square"[^>]*class="cx-node done[^"\n]*picked  /)
  expect(tree(undefined, true)).toContain('data-guide="res-r.hex"')
})

it('shows unlocked chapters together and includes an explicitly selected future chapter', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  expect(tree()).toContain('data-guide="res-r.splitter"')
  expect(tree()).not.toContain('data-guide="res-r.sub"')
  expect(tree('r.sub')).toContain('data-guide="res-r.sub"')
  game.state.ward = 3
  game.invalidate()
  expect(tree()).toContain('data-guide="res-r.sub"')
  expect(tree()).toContain('data-guide="res-r.square"')
})

it('moves all live calculation topics to their own searchable page', () => {
  const html = renderToStaticMarkup(<Calculations />)
  for (const id of CALCULATION_TERMS) expect(html).toContain(`id="calculation-${id}"`)
  expect(html.match(/data-search-title=/g)).toHaveLength(CALCULATION_TERMS.length)
  expect(renderToStaticMarkup(<RuleCards fresh={new Set()} onPick={() => undefined} />)).not.toContain('计算方法')
})

it('browsing research and calculations leaves game progression untouched', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const before = JSON.stringify(game.state)
  tree()
  renderToStaticMarkup(<Calculations />)
  expect(JSON.stringify(game.state)).toBe(before)
})
