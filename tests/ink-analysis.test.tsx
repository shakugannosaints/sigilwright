import { afterEach, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CoreInkBonus } from '../src/core/ink/types'
import { AmplifierInkBreakdown, InkBreakdown } from '../src/ui/studio/InkBreakdown'
import { ELEMENTS } from '../src/core/sigil/types'
import type { AmplifierInkBonus } from '../src/core/ink/types'
import { wikiEntryText } from '../src/ui/codex/wikiText'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { setLocale } from '../src/i18n'

afterEach(() => setLocale('zh-CN'))
const bonuses: CoreInkBonus[] = ['color', 'similar', 'opposite'].map((kind, i) => ({
  coreId: `core${i}`, index: i + 1, element: 'fire', shapeIds: [`s${i}`],
  kind: kind as CoreInkBonus['kind'], multiplier: 2 + i / 10,
}))
const markup = (pending = false, rows = bonuses) => renderToStaticMarkup(createElement(InkBreakdown, {
  bonuses: rows, pending, nf: 'scientific', focus: () => undefined,
}))

it('shows the settled pigment and parent-child multipliers as separate core bonuses', () => {
  const html = markup()
  expect(html).toContain('墨水加成')
  expect(html).toContain('阵核 1 · 炎')
  for (const label of ['彩墨增幅', '同相', '反相', '×2', '×2.1', '×2.2']) expect(html).toContain(label)
  expect(html).toMatch(/<details[^>]*open=""/)
  setLocale('en-US')
  for (const label of ['Ink bonuses', 'Pigment boost', 'In-phase Coloring', 'Out-of-phase Coloring']) expect(markup()).toContain(label)
})

it('hides an empty breakdown and suppresses stale multipliers while settlement is pending', () => {
  expect(markup(false, [])).toBe('')
  const html = markup(true)
  expect(html).toContain('aria-busy="true"')
  expect(html).toContain('disabled=""')
  expect(html).not.toContain('×2')
})

it('reports colored multipliers rather than multiplying the whole input and matches wiki terms in both locales', () => {
  const bonus: AmplifierInkBonus = { gain: Object.fromEntries(ELEMENTS.map(e => [e, 1.5])) as AmplifierInkBonus['gain'],
    dose: Object.fromEntries(ELEMENTS.map(e => [e, 10])) as AmplifierInkBonus['dose'], shapeIds: ['s1'] }
  const render = (pending = false) => renderToStaticMarkup(createElement(AmplifierInkBreakdown, { bonus, m: 3, pending, nf: 'scientific', focus: () => undefined }))
  expect(render()).toContain('增幅阵色契')
  expect(render()).toContain('×4'); expect(render()).not.toContain('×4.5')
  expect(render(true)).not.toContain('×4')
  expect(render(true)).toContain('aria-busy="true"')
  for (const locale of ['zh-CN', 'en-US'] as const) {
    setLocale(locale)
    const wiki = wikiEntryText(WIKI_ENTRIES.find(e => e.id === 'ink-bonus')!)
    expect(wiki).toContain('0.025')
    expect(wiki).toContain('mₑ')
    expect(wiki).not.toContain('{amplifierInkGain}')
  }
  expect(render()).toContain('Amplifier color affinity')
})
