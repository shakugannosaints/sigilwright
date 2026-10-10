import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { discoverableResearch, researchDiscoveryRuleIds } from '../src/core/economy/research-discovery'
import { ResearchDetail, ResearchTree, RuleCards } from '../src/ui/codex/Codex'
import { codexSearchItems } from '../src/ui/codex/search'
import { game } from '../src/ui/runtime'
import { getLocale, setLocale, t } from '../src/i18n'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state
const previousLocale = getLocale()
const future = R.research.all().find(r => (r.tier ?? 1) > 1 && r.branch !== 'ink' && discoverableResearch(r.id))!
const rules = researchDiscoveryRuleIds(future.id)
const detail = () => renderToStaticMarkup(<ResearchDetail id={future.id} onRule={() => undefined} onResearch={() => undefined} />)
beforeEach(() => {
  game.state = new Game().state
  game.state.researchDiscoveries = [future.id]
  for (const id of rules) game.state.rules[id] = 'aware'
  game.invalidate()
})
afterEach(() => { game.state = previous; game.invalidate(); setLocale(previousLocale) })
afterAll(() => vi.unstubAllGlobals())

it.each(['zh-CN', 'en-US'] as const)('reveals future research and discounted costs without enabling purchase in %s', locale => {
  setLocale(locale)
  expect(game.researchVisible(future.id)).toBe(false)
  const html = detail()
  expect(html).toContain(t(future.nameKey))
  expect(html).toContain(t('codex.discovery.badge'))
  expect(html).toContain(t('codex.discovery.stage', { name: `ward.${future.tier}` }))
  expect(html).toContain('cx-costs-row')
  expect(html).toMatch(new RegExp(`disabled=""[^>]*data-research="${future.id}"|data-research="${future.id}"[^>]*disabled=""`))
  expect(game.researchReady(future.id)).toBe(false)
  const tree = renderToStaticMarkup(<ResearchTree onlyReady={false} fresh={new Set()} onPick={() => undefined} />)
  const card = tree.match(new RegExp(`<button[^>]*data-guide="res-${future.id}"[^>]*>[\\s\\S]*?</button>`))![0]
  expect(card).toContain('discovered locked')
  expect(card).toContain(t(future.nameKey))
  expect(card).not.toContain('cx-done-label')
})

it('includes discovered future research in search and links discovered laws without mastery', () => {
  const select = vi.fn()
  const result = codexSearchItems(game, 'research', select, () => undefined).find(r => r.id === `research:${future.id}`)!
  expect(result.label).toBe(t(future.nameKey))
  result.select()
  expect(select).toHaveBeenCalledWith(future.id)
  const cards = renderToStaticMarkup(<RuleCards fresh={new Set()} onPick={() => undefined} />)
  const card = cards.match(new RegExp(`<button[^>]*data-rule="${rules[0]}"[^>]*>[\\s\\S]*?</button>`))![0]
  expect(card).toContain('cx-rule aware')
  expect(card).toContain(t('codex.discovery.rule'))
  expect(card).not.toContain('mastered')
})

it('removes discovery pricing and badge after the first paid research', () => {
  game.state.ward = future.tier ?? 1
  game.state.research.push(future.id)
  game.state.researchHistory.push(future.id)
  game.invalidate()
  expect(game.researchDiscount(future.id)).toBe(1)
  const html = detail()
  expect(html).not.toContain('data-research-discovery=')
  expect(html).toContain(t('codex.researched'))
})
