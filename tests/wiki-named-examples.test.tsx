import { afterEach, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { serialize } from '../src/core/save/save'
import { fmtMul } from '../src/core/math/format'
import { modValue } from '../src/core/stats/stats'
import { setLocale, t } from '../src/i18n'
import { game } from '../src/ui/runtime'
import { ExampleReveal } from '../src/ui/codex/ExampleReveal'
import { WikiExample, WikiExampleContent } from '../src/ui/codex/WikiExample'
import { SigilThumb } from '../src/ui/sigil/render'
import { emptyDoc } from '../src/core/sigil/types'
import { LeySpellcraftExample } from '../src/ui/codex/LeySpellcraftExample'
import { NamedAtlas } from '../src/ui/codex/Codex'
import { mechanismReferences } from '../src/ui/codex/mechanismReference'
import { referenceExamples } from '../src/ui/codex/referenceExamples'
import { referenceTargetForNamed, referenceTargetForTerm } from '../src/ui/codex/wikiReference'
import { wikiEntryText, searchWiki, wikiBlockText } from '../src/ui/codex/wikiText'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { GLOSSARY } from '../src/ui/kit/glossary'
import { GlossaryText } from '../src/ui/kit/Tip'
import { namedBonusText } from '../src/ui/curio'
import { setSigilPreviews, setWikiPreviews } from '../src/ui/kit/PreviewPolicy'
import * as leyModule from '../src/core/ley/ley'
import { exportLeyLines, importLeyLines } from '../src/core/ley/share'
import { SPELLCRAFT_EXAMPLES } from '../src/content/ley/spellcraft-examples'
import { LEY_SETTLEMENT } from '../src/core/ley/support'

const state = game.state
afterEach(() => { game.state = state; game.invalidate(); setLocale('zh-CN'); setSigilPreviews(true); setWikiPreviews(true); vi.restoreAllMocks() })
function fresh() { game.state = new Game().state; game.invalidate() }

it('keeps factories, drawings and code unmounted behind explicit confirmation', () => {
  const factory = vi.fn(() => <pre>solution</pre>)
  const html = renderToStaticMarkup(<ExampleReveal id="test">{factory}</ExampleReveal>)
  expect(factory).not.toHaveBeenCalled()
  expect(html).not.toContain('solution')
  expect(html).toContain(t('wiki.example.show'))
  for (const example of referenceExamples()) {
    const code = vi.fn(() => <pre>secret sample</pre>)
    const html = renderToStaticMarkup(<WikiExample id={example.id} code={code}/>)
    expect(html, example.id).not.toContain('<svg')
    expect(html, example.id).not.toContain('<pre')
    expect(code, example.id).not.toHaveBeenCalled()
  }
  const solve = vi.spyOn(leyModule, 'analyzeLey')
  for (const id of ['beams', 'orbits', 'junctions', 'combined']) {
    expect(renderToStaticMarkup(<LeySpellcraftExample id={id}/>)).not.toContain('<svg')
  }
  expect(solve).not.toHaveBeenCalled()
})

it('keeps both preview settings subordinate to explicit example confirmation', () => {
  setSigilPreviews(false)
  setWikiPreviews(true)
  const html = renderToStaticMarkup(<WikiExample id="triangle" code={value=><pre>{value}</pre>}/>)
  expect(html).not.toContain('<pre')
  expect(html).not.toContain('data-sigil-preview')
})

it.each([[false,false],[false,true],[true,false],[true,true]])('isolates page previews %s and Wiki drawings %s', (pages, wiki) => {
  setSigilPreviews(pages); setWikiPreviews(wiki)
  const example = referenceExamples().find(e => e.id === 'triangle')!
  const html = renderToStaticMarkup(<WikiExampleContent example={example} code={value => <pre>{value}</pre>}/>)
  expect(html.includes('data-wiki-diagram')).toBe(wiki)
  expect(html.includes('data-sigil-preview="disabled"')).toBe(!wiki)
  expect(html).toContain('<pre>')
  const page = renderToStaticMarkup(<SigilThumb doc={emptyDoc()}/>)
  expect(page.includes('data-sigil-preview="disabled"')).toBe(!pages)
})

it('keeps ley share codes and coordinates available with Wiki illustrations off', () => {
  setWikiPreviews(false)
  const example = referenceExamples().find(e => e.leyNamed === 'desargues')!
  const html = renderToStaticMarkup(<WikiExampleContent example={example} code={value => <pre>{value}</pre>}/>)
  expect(html).not.toContain('wiki-ley-reference')
  expect(html).toContain('SWL1.')
  expect(html).toContain('<table')
})

it.each(['zh-CN', 'en-US'] as const)('indexes public named figures, all curios and ley configurations before collection in %s', locale => {
  fresh(); setLocale(locale)
  const before = serialize(game.state)
  const named = mechanismReferences('named'), ley = mechanismReferences('ley')
  expect(named.map(n => n.id).sort()).toEqual(R.named.all().map(n=>'named-'+n.id).sort())
  expect(ley.filter(n=>n.id.startsWith('ley-named-'))).toHaveLength(R.leyNamed.all().length)
  const sample = vi.spyOn(R.named.must('named.seed'), 'sample')
  const text = wikiEntryText(WIKI_ENTRIES.find(e=>e.id==='named-reference')!)
  expect(text).not.toMatch(/\{[\w-]+\}|(?:named|wiki)\.[\w.-]+/)
  expect(text).toContain(t('named.c.rings.desc'))
  expect(searchWiki(t('ley.named.desargues')).map(e=>e.id)).toContain('ley')
  expect(sample).not.toHaveBeenCalled()
  expect(wikiBlockText({kind:'example',id:'named-named.seed'})).not.toContain('cx=')
  expect(serialize(game.state)).toBe(before)
})

it('allows secret designs to be consulted without recording discovery', () => {
  fresh()
  expect(mechanismReferences('named').some(n=>n.id==='named-named.gauss')).toBe(true)
  expect(renderToStaticMarkup(<GlossaryText>{t('named.gauss')}</GlossaryText>)).toContain('glossary-term')
  expect(game.namedDiscovered('named.gauss')).toBe(false)
  game.state.namedDiscoveries['named.gauss']=1; game.invalidate()
  expect(mechanismReferences('named').some(n=>n.id==='named-named.gauss')).toBe(true)
  expect(renderToStaticMarkup(<GlossaryText>{t('named.gauss')}</GlossaryText>)).toContain('glossary-term')
})

it.each(['zh-CN', 'en-US'] as const)('links names and Atlas entries to exact Wiki anchors in %s', locale => {
  fresh(); setLocale(locale)
  const html=renderToStaticMarkup(<NamedAtlas fresh={new Set()}/>)
  for(const n of R.named.all().filter(n=>!n.hidden)) {
    const target=referenceTargetForNamed(n.id)
    expect(referenceTargetForTerm(n.id)).toEqual(target)
    expect(html,n.id).toContain(`data-wiki-named="${n.id}"`)
    const term=GLOSSARY.find(e=>e.id===n.id)!
    expect(term.bodyKey,n.id).toBe(n.descKey)
    const link=renderToStaticMarkup(<GlossaryText>{t(n.nameKey)}</GlossaryText>)
    expect(link,n.id).toContain(`data-wiki-section="${target.section}"`)
    if(n.minor) expect(n.descKey,n.id).not.toBe('named.curio.desc')
  }
  for(const n of R.leyNamed.all()) {
    expect(referenceTargetForTerm('leyNamed.'+n.id)).toEqual(referenceTargetForNamed(n.id,true))
    expect(html,n.id).toContain(`data-wiki-ley-named="${n.id}"`)
    const entry=mechanismReferences('ley').find(e=>e.id==='ley-named-'+n.id)!
    expect(entry.description).toBe(t(n.nameKey+'.desc'))
  }
})

it('documents actual permanent modifier values for every named figure', () => {
  for(const n of R.named.all().filter(n=>!n.minor)) {
    const text=namedBonusText(n.id)
    for(const modifier of n.bonus) if(modifier.op==='mul') expect(text,n.id).toContain(fmtMul(modValue(modifier)))
    expect(text,n.id).not.toMatch(/\{\w+\}/)
  }
})

it('provides valid stroke share codes for all ley constructions and step examples', () => {
  for(const e of referenceExamples().filter(e=>e.ley)) {
    const lines=importLeyLines(exportLeyLines(e.ley!.lines))
    const analysis=leyModule.analyzeLey(e.ley!.points,lines,{tol:.001,maxLines:24,tune:(_k,v)=>v},R.leyRules.all(),R.leyNamed.all())
    if(e.leyNamed) expect(analysis.named,e.id).toContain(e.leyNamed)
    expect(lines.length,e.id).toBe(e.ley!.lines.length)
  }
  for(const e of SPELLCRAFT_EXAMPLES) {
    const lines=importLeyLines(exportLeyLines(e.strokes))
    expect(lines.length,e.id).toBe(e.strokes.length)
    for(const [i,line] of lines.entries()) expect({...line,id:e.strokes[i].id},e.id).toEqual(e.strokes[i])
  }
})

it('keeps the Desargues reference witnesses legible and spatially distinct', () => {
  const example=referenceExamples().find(e=>e.leyNamed==='desargues')!
  const points=example.ley!.points
  for(const [i,p] of points.entries()) {
    expect(Math.hypot(p.x,p.y)+LEY_SETTLEMENT.radius).toBeLessThan(1)
    for(const q of points.slice(0,i)) expect(Math.hypot(p.x-q.x,p.y-q.y)).toBeGreaterThan(2*LEY_SETTLEMENT.radius)
  }
})
