import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { ResearchEntries, RuleCards } from '../src/ui/codex/Codex'
import { Calculations } from '../src/ui/codex/Calculations'
import { CALCULATION_TERMS } from '../src/ui/kit/calculations'
import { game } from '../src/ui/runtime'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
afterAll(() => vi.unstubAllGlobals())
const previous = game.state
afterEach(() => { game.state = previous; game.invalidate() })
const list = (picked?: string) => renderToStaticMarkup(<ResearchEntries compact branch="all" onlyReady fresh={new Set()} onPick={() => undefined} picked={picked} />)

it('shows the first available research without fixed tree coordinates, even before it is affordable', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const html = list()
  expect(html).toContain('data-guide="res-r.square"')
  expect(html).toContain('cx-research-grid')
  expect(html).not.toContain('cx-links')
  expect(html).not.toContain('left:')
  expect(html).not.toContain('data-guide="res-r.hex"')
})

it('keeps a selected completed research visible under the available filter', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.square')
  game.invalidate()
  expect(list()).not.toContain('data-guide="res-r.square"')
  expect(list('r.square')).toContain('data-guide="res-r.square"')
})

it('keeps prerequisites and completed research accessible in category lists and the full tree', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const props = { onPick: () => undefined, fresh: new Set<string>(), branch: 'form' as const, onlyReady: false }
  const html = renderToStaticMarkup(<ResearchEntries {...props} compact />)
  expect(html).toContain('data-guide="res-r.hex"')
  expect(html).not.toContain('data-guide="res-r.splitter"')
  expect(renderToStaticMarkup(<ResearchEntries {...props} compact={false} />)).toContain('cx-links')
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
  list()
  renderToStaticMarkup(<Calculations />)
  expect(JSON.stringify(game.state)).toBe(before)
})
