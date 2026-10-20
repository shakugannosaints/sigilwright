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
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state
const previousLocale = getLocale()
const future = R.research.all().find(r => (r.tier ?? 1) > 1 && r.branch !== 'ink' && discoverableResearch(r.id))!
const rules = researchDiscoveryRuleIds(future.id)
const detail = () => renderToStaticMarkup(<ResearchDetail id={future.id} onRule={() => undefined} onResearch={() => undefined} />)

it.each(['zh-CN', 'en-US'] as const)('shows current and next graded amplifier strength with the existing research detail in %s', locale => {
  setLocale(locale)
  game.state.ward = 6
  game.state.research = ['r.amplifier', 'r.amp.wheel']
  game.state.researchLv['r.amp.wheel'] = 1
  game.state.rules['amp.wheel'] = 'mastered'
  game.invalidate()
  const render = () => renderToStaticMarkup(<ResearchDetail id="r.amp.wheel" onRule={() => undefined} onResearch={() => undefined} />)
  const first = render()
  expect(first).toContain('20%')
  expect(first).toContain('40%')
  expect(first).not.toContain('data-research-discovery="r.amp.wheel"')
  game.state.researchLv['r.amp.wheel'] = 5
  game.invalidate()
  const full = render()
  expect(full).toContain('100%')
  expect(full).toContain(t('codex.maxed'))
  expect(full).not.toContain('data-research="r.amp.wheel"')
})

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

it.each(['zh-CN', 'en-US'] as const)('shows segment-built Flame Edge as discovered but locked in %s', locale => {
  setLocale(locale)
  game.state = new Game().state
  game.state.research.push('r.segment')
  game.invalidate()
  let doc = emptyDoc()
  const points = [{ x: 0, y: -.6 }, { x: -.4, y: .5 }, { x: .4, y: .5 }]
  for (let i = 0; i < 3; i++) {
    const a = points[i], b = points[(i + 1) % 3]
    doc = addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
  }
  game.notice(game.analyzeDoc(doc))
  const html = renderToStaticMarkup(<ResearchDetail id="r.itri" onRule={() => undefined} onResearch={() => undefined} />)
  expect(html).toContain('data-research-discovery="r.itri"')
  expect(html).toContain(t('codex.discovery.badge'))
  expect(html).toMatch(/disabled=""[^>]*data-research="r.itri"|data-research="r.itri"[^>]*disabled=""/)
  const cards = renderToStaticMarkup(<RuleCards fresh={new Set()} onPick={() => undefined} />)
  const card = cards.match(/<button[^>]*data-rule="core.itri"[^>]*>[\s\S]*?<\/button>/)![0]
  expect(card).toContain(t('rule.core.itri'))
  expect(card).toContain('cx-rule aware')
  expect(card).not.toContain('mastered')
})
