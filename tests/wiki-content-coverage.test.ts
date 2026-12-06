import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { BAL } from '../src/content/economy/balance'
import { Game } from '../src/core/economy/game'
import { fmtPct } from '../src/core/math/format'
import { R } from '../src/core/registry'
import { getLocale, setLocale, t } from '../src/i18n'
import { mechanismReferences, type ReferenceSource } from '../src/ui/codex/mechanismReference'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { referenceTargetForTerm, useWikiReference } from '../src/ui/codex/wikiReference'
import { searchWiki, wikiEntryText } from '../src/ui/codex/wikiText'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { game } from '../src/ui/runtime'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }))
const state = game.state, locale = getLocale()
afterEach(() => { game.state = state; game.invalidate(); setLocale(locale); useWikiReference.setState({ reading: undefined }) })

function unlocked() {
  game.state = new Game().state
  game.state.ward = 6
  Object.assign(game.state.flags, { ending: 1, altar: 1 })
  Object.assign(game.state.life, { reforges: 1, ascensions: 1, unities: 2 })
  game.state.research = R.research.all().filter(r => !r.disabled && !r.retired).map(r => r.id)
  game.state.stars = R.stars.all().map(s => s.id)
  game.state.upgrades = Object.fromEntries(R.upgrades.all().map(u => [u.id, 1]))
  game.state.named = Object.fromEntries(R.named.all().map(n => [n.id, 1]))
  for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
  for (const named of R.leyNamed.all()) game.state.flags['ley.' + named.id] = 1
  game.invalidate()
}

it.each(['zh-CN', 'en-US'] as const)('covers registered content with resolved names, descriptions and article entries in %s', lang => {
  setLocale(lang); unlocked()
  const expected: Partial<Record<ReferenceSource, string[]>> = {
    rules: R.rules.all().map(r => 'rule-' + r.id),
    research: R.research.all().filter(r => !r.disabled && !r.retired).map(r => 'research-' + r.id),
    // sub-progression.ts retains these two legacy entitlements but retires their purchases.
    upgrades: R.upgrades.all().filter(u => !['a.depth', 'rw.depth'].includes(u.id)).map(u => 'upgrade-' + u.id),
    stars: R.stars.all().map(s => 'star-' + s.id),
    familiars: R.familiars.all().map(f => 'familiar-' + f.id),
    nodes: R.nodes.all().map(n => 'node-' + n.id),
    named: R.named.all().map(n => 'named-' + n.id),
    ley: [...R.leyRules.all().map(r => 'ley-' + r.id), ...R.leyNamed.all().map(n => 'ley-named-' + n.id)],
  }
  for (const [source, ids] of Object.entries(expected)) {
    const entries = mechanismReferences(source as ReferenceSource)
    expect(entries.map(e => e.id).sort(), source).toEqual(ids!.sort())
    expect(WIKI_ENTRIES.some(e => e.sections.some(s => s.blocks.some(b => b.kind === 'reference' && b.source === source))), source).toBe(true)
    for (const entry of entries) {
      expect(entry.description.length, entry.id).toBeGreaterThan(4)
      expect([entry.name, entry.description, ...entry.facts].join(' '), entry.id).not.toMatch(/\{[\w-]+\}|\b(?:rs|up|star|wiki|fam|node|rule)\.[\w.-]+/)
    }
  }
  for (const resource of R.resources.all()) expect(GLOSSARY.some(e => e.aliases.includes(t(resource.nameKey))), resource.id).toBe(true)
  for (const entry of GLOSSARY) {
    const target = referenceTargetForTerm(entry.id), article = WIKI_ENTRIES.find(e => e.id === target.id)
    expect(article, entry.id).toBeDefined()
    if (target.section) expect(article!.sections.some(s => s.id === target.section || s.blocks.some(b => b.kind === 'reference' && mechanismReferences(b.source).some(e => e.id === target.section))), entry.id).toBe(true)
  }
})

it.each(['zh-CN', 'en-US'] as const)('keeps the amplifier parameter names searchable and distinguishes their mechanics in %s', lang => {
  setLocale(lang); unlocked()
  const article = WIKI_ENTRIES.find(e => e.id === 'amplifier')!, text = wikiEntryText(article)
  for (const id of ['ampWeight', 'ampThroughput', 'ampScore', 'ampStrokeCost', 'ampParticipation', 'ampBaseThroughput', 'ampGeometricThroughput', 'ampFollow', 'ampChain', 'ampEfficiency', 'ampFullDepth', 'ampPaintFollow']) {
    const entry = GLOSSARY.find(e => e.id === id)!
    expect(glossaryParts(entry.name).filter(p => p.entry).map(p => p.entry!.id), id).toEqual([id])
    expect(searchWiki(entry.name).some(e => e.id === 'amplifier'), entry.name).toBe(true)
  }
  for (const value of [BAL.v9.amplifier.efficiency, ...BAL.v9.amplifier.tuning.map(t => t.efficiency)]) expect(text).toContain(fmtPct(value))
  for (const value of BAL.v6.follow) expect(text).toContain(fmtPct(value, 3))
  expect(text).toContain(t('wiki.catalog.research.title'))
  for (const key of ['stat.amp.chain', 'studio.amp.m.help', 'bp.amp.chain.help', 'bp.amp.efficiency.help', 'wiki.blueprint.flow.step.1', 'rs.amp.depth.desc', 'rs.amp.final.desc']) expect(t(key, { d: 3 }), key).not.toMatch(/串联深度|chain.depth/i)
})

it('keeps catalog visibility aligned with gameplay and never reveals unavailable upgrades or charts', () => {
  game.state = new Game().state; game.invalidate()
  expect(mechanismReferences('upgrades').map(e => e.id).sort()).toEqual(R.upgrades.all().filter(u => u.visible(game.state)).map(u => 'upgrade-' + u.id).sort())
  const stars = mechanismReferences('stars')
  expect(stars.some(s => s.id === 'star-' + R.stars.all().find(s => s.sky === 'crown')!.id)).toBe(false)
  expect(mechanismReferences('familiars')).toEqual([])
  game.state.life.ascensions = 1; game.invalidate()
  expect(mechanismReferences('stars').length).toBeGreaterThan(stars.length)
})

it.each(['zh-CN', 'en-US'] as const)('shows the minimum required grade of a prerequisite course in %s', lang => {
  setLocale(lang); unlocked()
  const course = R.research.must('r.course.1.2')
  const previous = R.research.must('r.course.1.1')
  const level = course.requiresLevels![previous.id]
  const entry = mechanismReferences('research').find(item => item.id === 'research-' + course.id)!
  const nameAndLevel = t('ui.text.4b6aec69f0', { p0: t(previous.nameKey), p1: level })
  expect(entry.facts).toContain(t('wiki.catalog.researchRequires', { names: nameAndLevel }))
})
