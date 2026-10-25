import {pigmentAppearance} from '../src/ui/sigil/inkDrawing'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach,expect,it,vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { ELEMENT_COLORS } from '../src/core/elements'
import { R } from '../src/core/registry'
import { getLocale,setLocale } from '../src/i18n'
import { ResearchDetail,RuleDetail } from '../src/ui/codex/Codex'
import { mechanismReferences } from '../src/ui/codex/mechanismReference'
import * as exampleModule from '../src/ui/codex/referenceExamples'
import { exampleDrawing } from '../src/ui/codex/referenceExamples'
import { WikiExample, WikiExampleContent } from '../src/ui/codex/WikiExample'
import { referenceTargetForResearch,referenceTargetForRule,useWikiReference } from '../src/ui/codex/wikiReference'
import { setSigilPreviews } from '../src/ui/kit/PreviewPolicy'
import { game } from '../src/ui/runtime'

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
  const example=exampleModule.referenceExamples().find(e=>e.id==='paint-amplifier')!
  const html=renderToStaticMarkup(<WikiExampleContent example={example} code={value=><pre>{value}</pre>}/>)
  const strokes=[...html.matchAll(/<path\b[^>]*>/g)].map(m=>m[0].match(/stroke="([^"]+)"/)?.[1])
  const color=(hex:string)=>pigmentAppearance([1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))).body
  expect(strokes).toContain(color(ELEMENT_COLORS.fire))
  expect(strokes).toContain(color(ELEMENT_COLORS.water))
  const lastBare=2,firstPaint=strokes.findIndex(s=>s===color(ELEMENT_COLORS.fire))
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
it('waits for confirmation before drawing or exposing commands, including enabled previews',()=>{
  const drawing=vi.spyOn(exampleModule,'exampleDrawing')
  const html=renderToStaticMarkup(<WikiExample id="paint-amplifier" code={value=><pre>{value}</pre>}/>)
  expect(html).toContain('data-wiki-reveal');expect(html).not.toContain('data-wiki-diagram')
  expect(html).not.toContain('<pre')
  expect(drawing).not.toHaveBeenCalled()
  expect(html).not.toContain('solid kind=')
  expect(exampleDrawing).toBe(drawing)
})
