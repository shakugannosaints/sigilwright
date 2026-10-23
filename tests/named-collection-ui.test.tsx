import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { NamedAtlas } from '../src/ui/codex/Codex'
import { codexSearchItems } from '../src/ui/codex/search'
import { game } from '../src/ui/runtime'
import { getLocale, setLocale, t } from '../src/i18n'
import { fmt } from '../src/core/math/format'
vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state, previousLocale = getLocale()
const id = 'named.c.twelve'
const atlas = () => renderToStaticMarkup(<NamedAtlas fresh={new Set()} />)
const entry = (html: string, id: string) => html.slice(html.indexOf(`data-atlas-entry="named:${id}"`) + 'data-atlas-entry='.length).split('data-atlas-entry=')[0]
beforeEach(() => { game.state = new Game().state; game.invalidate() })
afterEach(() => { game.state = previous; game.invalidate(); setLocale(previousLocale) })
afterAll(() => vi.unstubAllGlobals())
it.each(['zh-CN', 'en-US'] as const)('renders translated riddles for undiscovered ley figures in %s', locale => {
 setLocale(locale); game.state.ward = 5; game.state.research = ['r.ley']; game.invalidate()
 const html = atlas()
 for (const n of R.leyNamed.all()) {
  const key = `${n.flavorKey}.riddle`, text = t(key)
  expect(text).not.toBe(key)
  expect(html).toContain(text)
  expect(html).not.toContain(key)
 }
})
it.each(['zh-CN', 'en-US'] as const)('shows discovered figure and tool requirements without active rewards in %s', locale => {
 setLocale(locale); game.state.namedDiscoveries[id] = 1; game.invalidate()
 const card = entry(atlas(), id)
 expect(card).toContain(t(R.named.must(id).nameKey))
 expect(card).toContain(t('named.collection.locked'))
 expect(card).toContain(t(R.primitives.must('hex').nameKey))
 expect(card).toContain('data-collect-named=')
 expect(card).toContain('disabled=""')
 expect(card).not.toContain('cx-curio-reward')
 expect(card).toContain('cx-collection-preview')
 expect(card).toContain(t('named.collection.reward'))
 expect(card).not.toContain('cx-named-purchase')
})
it('keeps hidden names absent until actual discovery and then makes them searchable', () => {
 const hidden = R.named.all().find(n => n.hidden)!
 expect(atlas()).not.toContain(`data-atlas-entry="named:${hidden.id}"`)
 game.state.namedDiscoveries[hidden.id] = 1; game.invalidate()
 expect(atlas()).toContain(`data-atlas-entry="named:${hidden.id}"`)
 const navigate = vi.fn()
 const result = codexSearchItems(game, 'named', navigate, () => undefined).find(r => r.id === `named:${hidden.id}`)!
 expect(result.label).toBe(t(hidden.nameKey)); result.select(); expect(navigate).toHaveBeenCalledWith(hidden.id)
})
it('offers free collection after tools unlock without requiring the drawing', () => {
 game.state.namedDiscoveries[id] = 1
 game.state.research.push('r.square', 'r.hex'); game.invalidate()
 expect(game.canCollectNamed(id)).toBe(true)
 expect(game.state.designOrder).toHaveLength(0)
 const card = entry(atlas(), id)
 expect(card).toContain(t('named.collection.ready'))
 expect(card).not.toContain('disabled=""')
 expect(game.collectNamed(id)).toBe(true)
 const collected = entry(atlas(), id)
 expect(collected).toContain(t('named.collection.collected'))
 expect(collected).toContain('cx-curio-reward')
 expect(collected).not.toContain('data-collect-named=')
})
it('preserves purchase for undiscovered public entries and distinguishes ley discoveries', () => {
 expect(entry(atlas(), id)).toContain('cx-named-purchase')
 game.state.leyDiscoveries.quad = 1; game.invalidate()
 const html = atlas()
 expect(html).toContain('data-atlas-entry="ley:quad"')
 expect(html).toContain('data-collect-named="ley:quad"')
 expect(html).toContain(t('named.collection.ley'))
 expect(html.replace(/<[^>]*>/g, '')).toContain(t('toast.ley.named.body', {weight: fmt(R.leyNamed.must('quad').weight)}))
 expect(html).not.toContain('{weight}')
})
