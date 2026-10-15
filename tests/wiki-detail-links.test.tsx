import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,expect,it,vi} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {game} from '../src/ui/runtime'
import {ResearchDetail,RuleDetail} from '../src/ui/codex/Codex'
import {referenceTargetForResearch,referenceTargetForRule,useWikiReference} from '../src/ui/codex/wikiReference'
import {mechanismReferences} from '../src/ui/codex/mechanismReference'
import {getLocale,setLocale,t} from '../src/i18n'
import {WikiExample} from '../src/ui/codex/WikiExample'
import {setSigilPreviews} from '../src/ui/kit/PreviewPolicy'
import {exampleDrawing} from '../src/ui/codex/referenceExamples'
import * as exampleModule from '../src/ui/codex/referenceExamples'
import {ELEMENT_COLORS} from '../src/core/elements'

vi.hoisted(()=>vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{},removeItem:()=>{}}))
const state=game.state,locale=getLocale()
afterEach(()=>{game.state=state;game.invalidate();setLocale(locale);setSigilPreviews(true);useWikiReference.setState({reading:undefined});vi.restoreAllMocks()})
function unlocked(){
  game.state=new Game().state;game.state.ward=6;game.state.flags.ending=1
  game.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
  for(const r of R.rules.all())game.state.rules[r.id]='mastered'
  game.invalidate()
}
it('keeps the illustrated ring colors visible above the uncolored outlines',()=>{
  const html=renderToStaticMarkup(<WikiExample id="paint-amplifier" code={value=><pre>{value}</pre>}/>)
  const strokes=[...html.matchAll(/<polyline\b[^>]*>/g)].map(m=>m[0].match(/stroke="([^"]+)"/)?.[1])
  expect(strokes).toContain(ELEMENT_COLORS.fire)
  expect(strokes).toContain(ELEMENT_COLORS.water)
  const lastBare=strokes.lastIndexOf(undefined),firstPaint=strokes.findIndex(s=>!!s)
  expect(lastBare).toBeGreaterThanOrEqual(0)
  expect(firstPaint).toBeGreaterThan(lastBare)
})
it.each(['zh-CN','en-US'] as const)('links every active research and law detail to its exact article entry in %s',lang=>{
  setLocale(lang);unlocked()
  const researches=new Set(mechanismReferences('research').map(e=>e.id)),rules=new Set(mechanismReferences('rules').map(e=>e.id))
  for(const r of R.research.all().filter(r=>!r.disabled&&!r.retired)){
    const html=renderToStaticMarkup(<ResearchDetail id={r.id} onRule={()=>{}} onResearch={()=>{}}/>)
    expect(html,r.id).toContain(`data-wiki-research="${r.id}"`)
    const target=referenceTargetForResearch(r.id)
    if(target.section)expect(researches.has(target.section),r.id).toBe(true)
  }
  for(const r of R.rules.all()){
    expect(renderToStaticMarkup(<RuleDetail id={r.id} onResearch={()=>{}}/>),r.id).toContain(`data-wiki-rule="${r.id}"`)
    expect(rules.has(referenceTargetForRule(r.id).section!),r.id).toBe(true)
  }
})
it('locates an undiscovered law at its own placeholder without revealing its mechanics',()=>{
  game.state=new Game().state;game.invalidate()
  const target=referenceTargetForRule('st.space.ternary');expect(target).toEqual({id:'law-reference',section:'rule-st.space.ternary'})
  useWikiReference.setState({reading:target})
  const entry=mechanismReferences('rules').find(e=>e.id===target.section)!
  expect(entry.available).toBe(false);expect(entry.name).toBe(t('codex.rule.unknown'));expect(entry.description).toBe(t('codex.description.locked'))
  expect(renderToStaticMarkup(<RuleDetail id="st.space.ternary" onResearch={()=>{}}/>)).not.toContain(t('rule.st.space.ternary.desc'))
})
it('does no drawing or command construction for disabled previews and a closed drawing method',()=>{
  setSigilPreviews(false)
  const drawing=vi.spyOn(exampleModule,'exampleDrawing')
  const html=renderToStaticMarkup(<WikiExample id="paint-link" code={value=><pre>{value}</pre>}/>)
  expect(html).toContain('data-sigil-preview="disabled"');expect(html).not.toContain('data-wiki-diagram')
  expect(drawing).not.toHaveBeenCalled()
  expect(html).not.toContain('solid kind=')
  expect(exampleDrawing).toBe(drawing)
})
