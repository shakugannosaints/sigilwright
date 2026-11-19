import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { ResearchDetail, ResearchTree, RuleCards } from '../src/ui/codex/Codex'
import { R } from '../src/core/registry'
import { getLocale, setLocale, t } from '../src/i18n'
import { ruleStateKey } from '../src/ui/codex/search'
import { Calculations } from '../src/ui/codex/Calculations'
import { CALCULATION_TERMS } from '../src/ui/kit/calculations'
import { game } from '../src/ui/runtime'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
afterAll(() => vi.unstubAllGlobals())
const previous = game.state
afterEach(() => { game.state = previous; game.invalidate() })
const tree = (picked?: string, onlyReady = false) => renderToStaticMarkup(<ResearchTree onlyReady={onlyReady} fresh={new Set()} onPick={() => undefined} picked={picked} />)

it('distinguishes progression locks from undiscovered laws in both locales and updates noticed states', () => {
  game.state = new Game().state
  const locked = R.rules.all().find(r => r.discovery === 'research' && (game.state.rules[r.id] ?? 'unknown') === 'unknown')!
  const undiscovered = R.rules.all().find(r => r.discovery === 'explore' && (game.state.rules[r.id] ?? 'unknown') === 'unknown')!
  const locale = getLocale()
  try {
    for (const lang of ['zh-CN', 'en-US'] as const) {
      setLocale(lang)
      expect(t(ruleStateKey(game, locked.id))).toBe(lang === 'zh-CN' ? '未解锁' : 'Not unlocked')
      expect(t(ruleStateKey(game, undiscovered.id))).toBe(lang === 'zh-CN' ? '未发现' : 'Undiscovered')
      const html = renderToStaticMarkup(<RuleCards fresh={new Set()} onPick={() => undefined} />)
      for (const rule of [locked, undiscovered]) {
        const card = html.match(new RegExp(`data-rule="${rule.id}"[^>]*>[\\s\\S]*?</button>`))![0]
        expect(card).toContain(t(ruleStateKey(game, rule.id)))
      }
    }
    game.state.rules[undiscovered.id] = 'aware'
    expect(ruleStateKey(game, undiscovered.id)).toBe('codex.state.aware')
    game.state.rules[locked.id] = 'mastered'
    expect(ruleStateKey(game, locked.id)).toBe('codex.state.mastered')
  } finally { setLocale(locale) }
})

it('shows the first research at the start of the connected tree, even before it is affordable', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const html = tree()
  expect(html).toContain('data-guide="res-r.square"')
  expect(html).toContain('cx-links')
  expect(html).toMatch(/data-guide="res-r.square"[^>]*left:0;top:0/)
  expect(html).toContain('data-guide="res-r.hex"')
  expect(html).not.toContain('cx-chapter-label')
})

it('offers a single explicit action on a known unfinished selection, with its current funding state', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  expect(tree()).not.toContain('data-quick-research')
  expect(tree('r.sub')).not.toContain('data-quick-research')
  const quick = () => tree('r.hex').match(/data-quick-research="r.hex"[^>]*>[^<]*<\/button>/)![0]
  expect(quick()).toContain(t('codex.quick.locked'))
  game.state.research.push('r.square')
  game.invalidate()
  expect(quick()).toContain(t('codex.quick.need', { resource: t('res.insight') }))
  expect(quick()).toContain('disabled=""')
  for (const [id, amount] of Object.entries(game.researchCost('r.hex'))) game.state.res[id] = amount
  expect(quick()).not.toContain('disabled=""')
  expect(tree('r.hex').match(/data-quick-research=/g)).toHaveLength(1)
  expect(game.research('r.hex')).toBe(true)
  expect(tree('r.hex')).not.toContain('data-quick-research')
})

it('keeps geometric studies together while coloring purchases move to the star chart', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.flags.ending = 1
  game.state.ward = 6
  game.state.research.push('r.sub.curve')
  game.invalidate()
  const html = tree('r.sub.curve')
  for (const id of ['r.square', 'r.sub.curve']) expect(html).toContain(`data-guide="res-${id}"`)
  expect(html).not.toContain('data-guide="res-r.coating.entry"')
  expect(html).not.toContain('cx-campaigns')
})

it('highlights available research while retaining prerequisites and selected completed research', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.square')
  game.invalidate()
  expect(tree(undefined, true)).toMatch(/data-guide="res-r.square"[^>]*class="[^"]*muted/)
  const selected = tree('r.square', true).match(/data-guide="res-r.square"[^>]*>/)![0]
  expect(selected).toContain('picked')
  expect(selected).not.toContain('muted')
  expect(tree(undefined, true)).toContain('data-guide="res-r.hex"')
})

it('shows arrows and highlights the selected card\'s direct prerequisites, including completed ones', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.splitter', 'r.amplifier')
  game.invalidate()
  const html = tree('r.routing', true)
  for (const id of ['r.splitter', 'r.amplifier']) {
    const card = html.match(new RegExp(`data-guide="res-${id}"[^>]*>`))![0]
    expect(card).toContain('related')
    expect(card).not.toContain('muted')
    expect(html).toContain(`class="cx-link related" data-prerequisite="${id}" data-dependent="r.routing"`)
  }
  expect(html.match(/class="cx-link related"/g)).toHaveLength(2)
  expect(html).toContain('marker-end="url(')
})

it('also highlights direct successors without highlighting further descendants', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.course.1.1', 'r.course.1.2', 'r.course.1.3')
  game.invalidate()
  const html = tree('r.course.1.2', true)
  for (const id of ['r.course.1.1', 'r.course.1.3']) {
    const card = html.match(new RegExp(`data-guide="res-${id}"[^>]*>`))![0]
    expect(card).toContain('related')
    expect(card).not.toContain('muted')
  }
  expect(html).toContain('class="cx-link related" data-prerequisite="r.course.1.1" data-dependent="r.course.1.2"')
  expect(html).toContain('class="cx-link related" data-prerequisite="r.course.1.2" data-dependent="r.course.1.3"')
  expect(html.match(/class="cx-link related"/g)).toHaveLength(2)
  expect(html).not.toContain('class="cx-link related" data-prerequisite="r.course.1.3" data-dependent="r.course.1.4"')
})

it('lists navigable prerequisites and successors for completed research and preserves level requirements', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.research.push('r.course.1.1', 'r.course.1.2', 'r.course.1.3')
  game.invalidate()
  const html = renderToStaticMarkup(<ResearchDetail id="r.course.1.2" onRule={() => undefined} onResearch={() => undefined} />)
  expect(html).toContain('前置：')
  expect(html).toContain('后续：')
  expect(html).toMatch(/<button[^>]+data-research-ref="r.course.1.1"/)
  expect(html).toMatch(/<button[^>]+data-research-ref="r.course.1.3"/)
  expect(html).toContain(`${t(R.research.must('r.course.1.1').nameKey)} 1级`)
  expect(html).not.toContain('data-research-ref="r.course.1.4"')
})

it('indicates an empty side and excludes disabled successors from the detail links', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.state.ward = 6
  game.invalidate()
  const html = renderToStaticMarkup(<ResearchDetail id="r.sub.full" onRule={() => undefined} onResearch={() => undefined} />)
  expect(html).toContain('后续：')
  expect(html).not.toContain('data-research-ref="r.boundary.scale"')
  const root = renderToStaticMarkup(<ResearchDetail id="r.splitter" onRule={() => undefined} onResearch={() => undefined} />)
  expect(root).toContain('<span>前置：</span><span>无</span>')
})

it('keeps future placeholders in the original tree and preserves positions as chapters unlock', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  const before = tree()
  expect(before).toContain('data-guide="res-r.splitter"')
  expect(before).toMatch(/data-guide="res-r.sub"[^>]*class="cx-node veiled/)
  const position = (html: string) => html.match(/data-guide="res-r.sub"[^>]*style="([^"]+)"/)![1]
  expect(position(tree('r.sub'))).toBe(position(before))
  game.state.ward = 3
  game.invalidate()
  const after = tree()
  expect(after).not.toMatch(/data-guide="res-r.sub"[^>]*class="cx-node veiled/)
  expect(position(after)).toBe(position(before))
  expect(after).toContain('data-guide="res-r.square"')
})

it('moves all live calculation topics to their own searchable page', () => {
  const html = renderToStaticMarkup(<Calculations />)
  for (const id of CALCULATION_TERMS) expect(html).toContain(`data-wiki-entry="${id}"`)
  expect(html).toContain('id="calculation-orientation"')
  expect(html).toContain('wiki-reader')
  expect(renderToStaticMarkup(<RuleCards fresh={new Set()} onPick={() => undefined} />)).not.toContain('计算方法')
})

it('browsing research and calculations leaves game progression untouched', () => {
  game.state = new Game().state
  game.state.flags.altar = 1
  game.invalidate()
  // Do not let initialization hide the regression: a cold read used to write
  // this legacy sentinel via ruleDesc -> game.ctx() -> game.precision().
  game.state.life.precisionBest = 1
  const before = JSON.stringify(game.state)
  tree()
  expect(JSON.stringify(game.state)).toBe(before)
  renderToStaticMarkup(<ResearchDetail id="r.splitter" onRule={() => undefined} onResearch={() => undefined} />)
  expect(JSON.stringify(game.state)).toBe(before)
  renderToStaticMarkup(<Calculations />)
  expect(JSON.stringify(game.state)).toBe(before)
})
