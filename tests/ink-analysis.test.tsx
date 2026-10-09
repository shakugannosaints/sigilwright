import { afterEach, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CoreInkBonus } from '../src/core/ink/types'
import { InkBreakdown } from '../src/ui/studio/InkBreakdown'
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
  for (const label of ['Ink bonuses', 'Pigment boost', 'Similar colors', 'Contrasting colors']) expect(markup()).toContain(label)
})

it('hides an empty breakdown and suppresses stale multipliers while settlement is pending', () => {
  expect(markup(false, [])).toBe('')
  const html = markup(true)
  expect(html).toContain('aria-busy="true"')
  expect(html).toContain('disabled=""')
  expect(html).not.toContain('×2')
})
