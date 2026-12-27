import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { game } from '../src/ui/runtime'
import { RuleDetail, ResearchDetail } from '../src/ui/codex/Codex'
import { codexSearchItems } from '../src/ui/codex/search'
import { wikiBlockText, wikiGlossary, searchWiki } from '../src/ui/codex/wikiText'
import { mechanismReferences } from '../src/ui/codex/mechanismReference'
import { exampleForRule } from '../src/ui/codex/referenceExamples'
import { GlossaryText } from '../src/ui/kit/Tip'
import { commandAvailable, ruleHintAvailable } from '../src/ui/kit/contentVisibility'
import { getLocale, setLocale, t } from '../src/i18n'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
const previous = game.state, locale = getLocale()
beforeEach(() => { game.state = new Game().state; game.invalidate() })
afterEach(() => { game.state = previous; game.invalidate(); setLocale(locale) })
afterAll(() => vi.unstubAllGlobals())
const plain = (html: string) => html.replace(/<[^>]*>/g, '')
const rule = (id: string) => plain(renderToStaticMarkup(<RuleDetail id={id} onResearch={() => undefined} />))
const research = (id: string) => plain(renderToStaticMarkup(<ResearchDetail id={id} onRule={() => undefined} onResearch={() => undefined} />))

it.each(['zh-CN', 'en-US'] as const)('documents curve tools before their hints and commands unlock in %s', lang => {
  setLocale(lang)
  game.state.ward = 4
  game.invalidate()
  for (const [prim, law, unlock] of [['cycloid', 'st.lock', 'r.cycloid'], ['rose', 'st.petal', 'r.rose'], ['spiral', 'st.growth', 'r.spiral']]) {
    const r = R.rules.must(law)
    expect(rule(law)).toContain(t('codex.description.locked'))
    expect(rule(law)).not.toContain(t(r.hintKey!))
    expect(wikiGlossary().some(e => e.nameKey === R.primitives.must(prim).nameKey)).toBe(true)
    expect(wikiBlockText({ kind: 'commands' })).toContain(R.commands.must(`cmd.${prim}`).syntax)
    expect(renderToStaticMarkup(<GlossaryText>{t(R.primitives.must(prim).nameKey)}</GlossaryText>)).toContain('glossary-term')
    expect(commandAvailable(game, 'cmd.' + prim)).toBe(false)
    game.state.research.push(unlock)
    game.invalidate()
    expect(ruleHintAvailable(game, law)).toBe(true)
    expect(rule(law)).toContain(t(r.hintKey!))
    expect(commandAvailable(game, 'cmd.' + prim)).toBe(true)
  }
})

it('keeps locked rule effects out of progression details and codex search, even through a direct ID', () => {
  const r = R.rules.must('core.square')
  expect(rule(r.id)).not.toContain(t(r.descKey))
  expect(rule(r.id)).toContain(t('codex.description.locked'))
  expect(codexSearchItems(game, 'rules', () => {}, () => {}).some(e => e.id === `rule:${r.id}`)).toBe(false)
  game.state.rules[r.id] = 'mastered'
  game.invalidate()
  expect(codexSearchItems(game, 'rules', () => {}, () => {}).some(e => e.id === `rule:${r.id}`)).toBe(true)
})

it('only links to the purchase chart once unlocked while keeping the wiki link', () => {
  const detail = () => renderToStaticMarkup(<RuleDetail id="paint.boundary" onResearch={() => undefined} />)
  expect(detail()).toContain('data-wiki-rule="paint.boundary"')
  expect(detail()).not.toContain(t('coating.starLink'))
  game.state.life.ascensions = 1
  expect(detail()).toContain(t('coating.starLink'))
})

it('preserves actionable exploration hints in the current tier without revealing future hints', () => {
  expect(rule('st.incircle')).toContain(t('hint.rule.st.incircle'))
  expect(rule('st.concur')).not.toContain(t('hint.rule.st.concur'))
  game.state.ward = 6
  game.invalidate()
  expect(rule('st.concur')).toContain(t('hint.rule.st.concur'))
})

it('keeps buyable benefits visible without funds, but waits to show native drawing instructions', () => {
  game.state.flags.altar = 1
  game.invalidate()
  expect(game.researchReady('r.square')).toBe(true)
  expect(game.canAfford(game.researchCost('r.square'))).toBe(false)
  expect(research('r.square')).toContain(t('codex.description.locked'))
  expect(research('r.square')).toContain(t('prim.square'))
  game.state.ward = 4
  game.state.research.push('r.ley')
  game.invalidate()
  const candidate = R.research.all().find(r => game.researchReady(r.id) && !r.unlocks.prims?.length && r.descKey && !game.hasResearch(r.id))!
  expect(research(candidate.id)).toContain(t(candidate.descKey))
})

it('preserves real early geometric discovery, discount and explanation without granting mastery', () => {
  game.state.research.push('r.segment')
  game.invalidate()
  let doc = emptyDoc()
  const points = [{ x: 0, y: -.6 }, { x: -.4, y: .5 }, { x: .4, y: .5 }]
  for (let i = 0; i < 3; i++) {
    const a = points[i], b = points[(i + 1) % 3]
    doc = addShape(doc, 'segment', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }).doc
  }
  game.notice(game.analyzeDoc(doc))
  expect(game.researchDiscovered('r.itri')).toBe(true)
  expect(game.state.rules['core.itri']).toBe('aware')
  expect(research('r.itri')).toContain(t('codex.discovery.badge'))
  expect(research('r.itri')).toContain(t('rs.itri.desc'))
  expect(rule('core.itri')).toContain(t('rule.core.itri'))
  expect(codexSearchItems(game, 'rules', () => {}, () => {}).some(e => e.id === 'rule:core.itri')).toBe(true)
  expect(game.researchReady('r.itri')).toBe(false)
})

it('indexes glossary definitions before and after unlocking tools', () => {
  const body = t('ui.text.a0bbc051cb')
  expect(wikiBlockText({ kind: 'glossary' })).toContain(body)
  expect(searchWiki(body).map(e => e.id)).toContain('term-index')
  game.state.research.push('r.cycloid')
  game.invalidate()
  expect(wikiBlockText({ kind: 'glossary' })).toContain(body)
  expect(searchWiki(body).map(e => e.id)).toContain('term-index')
})

it('links harmony from the subarray requirement to its full rule and example before discovery', () => {
  setLocale('zh-CN')
  const html = renderToStaticMarkup(<GlossaryText>{t('research.flag.ability.subSource')}</GlossaryText>)
  expect(html).toContain('data-glossary-term="harmony" data-wiki-article="law-reference" data-wiki-section="rule-st.harmony"')
  expect(searchWiki('和声').map(e => e.id)).toContain('law-reference')
  const law = mechanismReferences('rules').find(e => e.id === 'rule-st.harmony')!
  expect(law.name).toBe('和声')
  expect(law.description).toContain('2、黄金比、√2 或 √3')
  expect(exampleForRule('st.harmony')?.id).toBe('harmony')
  expect(game.state.rules['st.harmony'] ?? 'unknown').toBe('unknown')
})
