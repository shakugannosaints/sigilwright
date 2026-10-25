import { afterEach, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { setLocale, t } from '../src/i18n'
import { CoreOverlapBreakdown } from '../src/ui/studio/CoreOverlapBreakdown'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { wikiEntryText, wikiText, searchWiki } from '../src/ui/codex/wikiText'
import { referenceTargetForTerm } from '../src/ui/codex/wikiReference'
import { OVERLAP_FREE, OVERLAP_RETAIN } from '../src/core/sigil/overlap'
import { fmtPct } from '../src/core/math/format'

afterEach(() => setLocale('zh-CN'))

it.each(['zh-CN', 'en-US'] as const)('keeps overlap counts visible with a canonical help destination in %s', locale => {
  setLocale(locale)
  const html = renderToStaticMarkup(<CoreOverlapBreakdown pending={false} focus={() => {}} overlap={{ taxed: 1, cores: [{ coreIds: ['c1'], shapeIds: ['s1'], elements: ['fire'], count: 8, efficiency: .9 }] }} />)
  expect(html).toContain(t('studio.overlap.summary', { n: 1, total: 1 }))
  expect(html).toContain('data-wiki-article="overlap"')
  expect(html).toContain('data-wiki-section="counting"')
  expect(html).not.toContain('an-sub-note')
  expect(referenceTargetForTerm('coreOverlap')).toEqual({ id: 'overlap', section: 'counting' })
})

it.each(['zh-CN', 'en-US'] as const)('preserves relocated explanations in complete, searchable articles in %s', locale => {
  setLocale(locale)
  const coverage: Record<string, string[]> = {
    'workshop-analysis': ['studio.sub.qualityHelp', 'studio.geometry.coreBreakdown.help', 'studio.geometry.coreSub.help', 'studio.geometry.coreLocateHelp', 'studio.curve.benchmark', 'studio.delta.help', 'studio.bonuses.help', 'studio.bonuses.instances.help', 'studio.bonuses.ley.help'],
    'sub-transfer': ['studio.sub.help', 'studio.sub.mergedHelp'],
    painting: ['paint.editor.symmetricHint', 'paint.editor.preciseHint', 'paint.editor.economyHint', 'paint.editor.hint.range'],
    coating: ['coating.marginal', 'coating.usage.note', 'wiki.coating.windCoverage'],
    sharing: ['share.code.help', 'share.album.code.help', 'share.svg.help'],
    saves: ['settings.slots.help'], speedrun: ['speedrun.help', 'speedrun.scope'],
    blueprint: ['bp.replace.help'], album: ['album.review.direct', 'album.legacy.help'],
  }
  for (const [id, keys] of Object.entries(coverage)) {
    const article = WIKI_ENTRIES.find(e => e.id === id)!, body = wikiEntryText(article)
    for (const key of keys) expect(body, `${id}: ${key}`).toContain(t(key))
    expect(searchWiki(wikiText(article.title)).some(e => e.id === id), id).toBe(true)
    expect(body, id).not.toMatch(/\{\w+\}|wiki\.[\w.-]+/)
  }
})

it.each(['zh-CN', 'en-US'] as const)('derives overlap examples and efficiencies from the production constants in %s', locale => {
  setLocale(locale)
  const text = wikiText('wiki.overlap.example')
  for (const value of [OVERLAP_FREE, OVERLAP_FREE + 1, OVERLAP_FREE + 2, fmtPct(OVERLAP_RETAIN), fmtPct(OVERLAP_RETAIN ** 2)]) expect(text).toContain(String(value))
  expect(text).not.toMatch(/\{\w+\}/)
})
