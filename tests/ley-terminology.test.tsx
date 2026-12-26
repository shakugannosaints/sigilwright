import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { setLocale, t } from '../src/i18n'
import { GLOSSARY, LEY_REWARD_TERMS, LEY_TOOL_TERMS, glossaryParts } from '../src/ui/kit/glossary'
import { GlossaryText, TipBody } from '../src/ui/kit/Tip'
import { explanationSummary, referenceTargetForTerm } from '../src/ui/codex/wikiReference'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { searchWiki, wikiBlockText, wikiEntryText, wikiText } from '../src/ui/codex/wikiText'
import { LEY_SETTLEMENT, settleLey } from '../src/core/ley/support'

afterEach(() => setLocale('zh-CN'))
describe('ley terminology and explanations', () => {
  it.each(['zh-CN', 'en-US'] as const)('resolves formal names, hover summaries and Wiki destinations in %s', locale => {
    setLocale(locale)
    const terms = GLOSSARY.filter(term => term.id.startsWith('ley.') || term.id.startsWith('leyTool.') || term.id.startsWith('leySpellcraft'))
    expect(terms).toHaveLength(20)
    for (const term of terms) {
      expect(glossaryParts(term.name).flatMap(part => part.entry ? [part.entry.id] : []), term.name).toEqual([term.id])
      const summary = explanationSummary(term.body)
      expect(summary, term.name).not.toContain('…')
      expect(summary, term.name).toMatch(locale === 'zh-CN' ? /支撑|阵图|系数|直线|线段|圆弧/ : /support|multipl|benefit|appl|determines|settles/i)
      expect(term.body, term.name).not.toMatch(/不是|不会|不能|无需|并非|而非|\bnot\b|doesn’t|doesn't/i)
      const target = referenceTargetForTerm(term.id), article = WIKI_ENTRIES.find(entry => entry.id === target.id)!
      expect(article, term.id).toBeDefined()
      expect(new Set(article.related).size, article.id).toBe(article.related.length)
      expect(article.sections.some(section => section.id === target.section), term.id).toBe(true)
      expect(searchWiki(term.name).some(entry => entry.id === target.id), term.name).toBe(true)
      expect(wikiEntryText(article), term.name).toContain(term.name)
      const trigger = renderToStaticMarkup(<GlossaryText>{term.name}</GlossaryText>)
      expect(trigger, term.id).toContain('class="glossary-term"')
      const tooltip = renderToStaticMarkup(<TipBody title={term.name} body={term.body} target={{ id: 'term-index', term: term.id }} />)
      expect(tooltip, term.id).toContain('tip-reference-link')
      expect(tooltip.replace(/<[^>]*>/g, ''), term.id).toContain(summary)
    }
    for (const key of ['ley.relation.tangent', 'ley.relation.paired']) {
      expect(glossaryParts(t(key)).flatMap(part => part.entry ? [part.entry.id] : [])).toEqual(['leySpellcraft.tangent'])
    }
  })

  it.each(['zh-CN', 'en-US'] as const)('reuses the same definitions in scoped Wiki sections in %s', locale => {
    setLocale(locale)
    for (const [articleId, sectionId, terms] of [
      ['ley', 'terms', LEY_REWARD_TERMS], ['ley-spellcraft', 'tools', LEY_TOOL_TERMS],
    ] as const) {
      const section = WIKI_ENTRIES.find(entry => entry.id === articleId)!.sections.find(section => section.id === sectionId)!
      const block = section.blocks.find(block => block.kind === 'glossary')!
      expect(block).toMatchObject({ kind: 'glossary', ids: terms.map(term => term.id) })
      const text = wikiBlockText(block)
      for (const term of terms) expect(text).toContain(`${term.name} ${term.body}`)
      expect(text).not.toContain(GLOSSARY.find(term => term.id === 'ampFullDepth')!.name)
    }
    for (const key of ['rs.d.ley.spellcraft.desc', 'up.rw.spellcraft.desc']) {
      expect(glossaryParts(t(key)).some(part => part.entry?.id === 'ley.factor')).toBe(true)
    }
    for (const id of ['ley.factor', 'ley.familyFactor']) {
      expect(glossaryParts(t('wiki.spellcraft.reward.1')).some(part => part.entry?.id === id)).toBe(true)
    }
    for (const id of ['tangent', 'orbit', 'junction']) {
      expect(glossaryParts(t(`star.s5.spellcraft.${id}.desc`)).some(part => part.entry?.id === 'ley.familyFactor')).toBe(true)
      expect(glossaryParts(t(`rs.ley.${id}.desc`)).some(part => part.entry?.id === `leySpellcraft.${id}`)).toBe(true)
    }
  })

  it('matches the worked support example to native settlement with shared tracks', () => {
    const points = [{ id: 'a', x: -.5, y: 0, gen: true }, { id: 'b', x: .5, y: 0, gen: true }]
    const result = settleLey(points, [
      { family: 'paired', receivers: [0, 1], witnesses: [0, 1], tracks: [0, 1], weight: 3 },
      { family: 'single', receivers: [0, 1], witnesses: [0, 1], tracks: [0], weight: 1 },
    ])
    expect(result.freedom).toEqual([1, 1])
    expect(result.scores).toEqual([2, 2])
    expect(result.mul[0]).toBeCloseTo(1 + LEY_SETTLEMENT.scale * (Math.sqrt(3) - 1), 12)
    expect(result.familyBonus.single).toEqual([0, 0])
    for (const locale of ['zh-CN', 'en-US'] as const) {
      setLocale(locale)
      const example = wikiText('wiki.ley.settlement.example')
      for (const value of ['1.5', 'W = 3', 'S = 2', '100%']) expect(example).toContain(value)
      expect(wikiText('wiki.ley.multiplier.0')).toContain(String(LEY_SETTLEMENT.scale))
    }
  })
})
