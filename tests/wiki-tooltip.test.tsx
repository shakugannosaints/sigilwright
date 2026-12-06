import { afterEach, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { GlossaryText, Help, TipBody } from '../src/ui/kit/Tip'
import { definitionTargetForTerm, explanationSummary, openWiki, topicForTerm, useWikiReference } from '../src/ui/codex/wikiReference'
import { GLOSSARY } from '../src/ui/kit/glossary'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { useUI } from '../src/ui/store'
import { game } from '../src/ui/runtime'
import { setLocale } from '../src/i18n'
import zh from '../src/i18n/zh-CN.json'
import en from '../src/i18n/en-US.json'

const initial = useUI.getState()
afterEach(() => { useUI.setState(initial); useWikiReference.setState({ target: undefined, detail: undefined, nonce: 0 }); setLocale('zh-CN') })
it('keeps a complete summary sentence and preserves decimal values', () => {
  expect(explanationSummary('倍率为 0.75。后面的完整公式。')).toBe('倍率为 0.75。')
  expect(explanationSummary('The factor is 0.75. Complete formula follows.')).toBe('The factor is 0.75.')
  expect(explanationSummary('First paragraph\nSecond paragraph')).toBe('First paragraph')
  const condition = 'Each eligible amplifier multiplies its throughput-limited gain by the factor for the current layer and applies that gain only to input that has not yet reached the learned chain limit of 4 amplifications.'
  expect(explanationSummary(condition + ' Additional details.')).toBe(condition)
})
it('renders a short hover summary, retains operational facts and moves long detail out of hover', () => {
  const html = renderToStaticMarkup(<TipBody title="示例" body="概要。完整推导。" extra={<div>当前费用 25</div>} />)
  expect(html).toContain('概要。'); expect(html).toContain('当前费用 25')
  expect(html).not.toContain('完整推导')
  expect(html).toContain('tip-reference-link')
  expect(renderToStaticMarkup(<TipBody title="详情" body="概要。" extra="完整明细" facts={null} />)).not.toContain('完整明细')
})
it('opens a term directly, closes a blocking modal, and leaves game progression unchanged', () => {
  useUI.setState({ view: 'studio', modal: { kind: 'settings' } })
  const before = JSON.stringify(game.state)
  openWiki({ id: 'term-index', term: 'throughput' })
  expect(useUI.getState()).toMatchObject({ view: 'library', prevView: 'studio', modal: null, codexFocus: undefined })
  expect(useWikiReference.getState().target).toEqual({ id: 'term-index', term: 'throughput' })
  const first = useWikiReference.getState().nonce
  openWiki({ id: 'term-index', term: 'throughput' })
  expect(useWikiReference.getState().nonce).toBe(first + 1)
  expect(JSON.stringify(game.state)).toBe(before)
})
it('preserves complete contextual detail independently of the hover summary', () => {
  useUI.setState({ view: 'codex' })
  const detail = { title: '当前说明', content: '概要。完整推导及数值。' }
  openWiki({ id: 'context' }, detail)
  expect(useWikiReference.getState().detail).toBe(detail)
  openWiki({ id: 'terms' })
  expect(useWikiReference.getState().detail).toBe(detail)
  useUI.setState({ gameNonce: initial.gameNonce + 1 })
  expect(useWikiReference.getState().detail).toBeUndefined()
})
it('uses canonical interface terms in the reference notation', () => {
  expect(en['wiki.terms.objects.cell.4.0']).toBe(`${en['stat.slots']} / ${en['stat.ins.slots']}`)
  expect(zh['wiki.ley.intro']).toContain(zh['nav.ley'])
  expect(en['wiki.album.title']).toContain(en['album.title'])
  expect(en['wiki.ley.intro']).toContain(en['nav.ley'])
  for (const dict of [zh, en]) {
    const wiki = Object.entries(dict).filter(([key]) => key.startsWith('wiki.'))
    expect(wiki.filter(([, value]) => /\\n|[ \t]+\n/.test(value))).toEqual([])
  }
})
it('links reference explanations to existing mechanism articles', () => {
  const ids = new Set(WIKI_ENTRIES.map(entry => entry.id))
  for (const term of GLOSSARY) expect(ids.has(topicForTerm(term.id)), term.id).toBe(true)
})

it('uses exact local term anchors and keeps category terms on a definition', () => {
  expect(definitionTargetForTerm('ampChain')).toEqual({ id: 'amplifier', section: 'progression', term: 'ampChain' })
  expect(definitionTargetForTerm('paint.retention')).toEqual({ id: 'coating', section: 'reading', term: 'paint.retention' })
  expect(definitionTargetForTerm('curio.instant')).toEqual({ id: 'term-index', term: 'curio.instant' })
  const html = renderToStaticMarkup(<GlossaryText>{zh['glossary.paint.retention.name']}</GlossaryText>)
  expect(html).toContain('data-wiki-article="coating"')
  expect(html).toContain('data-wiki-section="reading"')
})

it('resolves a localized tooltip title to its own definition in both languages', () => {
  for (const locale of ['zh-CN', 'en-US'] as const) {
    setLocale(locale)
    const entry = GLOSSARY.find(term => term.id === 'paint.retention')!
    for (const tip of [<Help title={entry.name}>{entry.body}</Help>, <TipBody title={entry.name} body={entry.body} />]) {
      const html = renderToStaticMarkup(tip)
      expect(html).toContain('data-wiki-article="coating" data-wiki-section="reading" data-wiki-term="paint.retention"')
    }
  }
})

it('keeps retired help readable when its standalone article has been removed', () => {
  expect(renderToStaticMarkup(<Help title="加工阵" article="ink-processing">加工说明</Help>)).toContain('data-wiki-article="context"')
})
