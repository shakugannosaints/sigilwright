import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,expect,it,vi} from 'vitest'
import '../src/content'
import {PaintAnalysis} from '../src/ui/studio/PaintControls'
import type {PaintResult} from '../src/core/paint/types'
import {getLocale,setLocale,t} from '../src/i18n'
import * as tips from '../src/ui/kit/Tip'
import {WIKI_ENTRIES} from '../src/ui/codex/wikiCatalog'
import {wikiBlockText} from '../src/ui/codex/wikiText'

const locale=getLocale()
afterEach(()=>{vi.restoreAllMocks();setLocale(locale)})
it.each(['zh-CN','en-US'] as const)('summarizes hundreds of contributions by law without mounting hidden evidence in %s',locale=>{
  setLocale(locale)
  const result:PaintResult={version:1,complete:true,used:0,budget:48,dilution:1,
    source:Object.fromEntries(Array.from({length:200},(_,i)=>['c'+i,1.15])),fusion:{f1:1.1,f2:1.2},
    lines:Array.from({length:300},(_,i)=>({law:i<200?'core':'reference',score:i<100?0:1,gain:i<100?0:.15,active:true,ids:['s'+i],element:'fire'}))}
  const html=renderToStaticMarkup(<PaintAnalysis result={result} highlight={()=>{}}/>)
  expect(html.match(/class="paint-law-group"/g)).toHaveLength(2)
  expect(html).toContain(t('coating.relations',{n:200}))
  expect(html).toContain(t('coating.relations',{n:100}))
  expect(html).not.toContain('class="paint-evidence"')
  expect(html).toContain(t('coating.sourceSummary',{n:200,range:'×1.150'}))
  expect(html).toContain(t('coating.fusionSummary',{n:2,range:'×1.100–×1.200'}))
  expect(html).not.toMatch(/\{\w+\}/)
})
it('keeps incomplete and unresolved results explicit rather than rendering partial contributions',()=>{
  expect(renderToStaticMarkup(<PaintAnalysis/>)).toContain(t('coating.unresolved'))
  const result:PaintResult={version:1,complete:false,used:5,budget:4,dilution:.8,source:{},fusion:{},lines:[]}
  const html=renderToStaticMarkup(<PaintAnalysis result={result}/>)
  expect(html).toContain(t('coating.unfinished'))
  expect(html).not.toContain('paint-law-group')
})
it('collapses correspondence ranges that round to the same displayed value',()=>{
  const result:PaintResult={version:1,complete:true,used:16,budget:48,dilution:1,source:{a:4,b:4-1e-10},fusion:{},
    lines:[1,1-1e-10].map(score=>({law:'symmetry',score,gain:1.95*score,active:true,ids:['a']}))}
  const html=renderToStaticMarkup(<PaintAnalysis result={result}/>)
  expect(html).toContain(t('coating.sourceSummary',{n:2,range:'×4.000'}))
  expect(html).not.toContain('100–100');expect(html).not.toContain('195–195')
})
it('withholds provisional applied multipliers while coloring is deferred',()=>{
  const result:PaintResult={version:1,complete:true,regionsComplete:false,used:16,budget:48,dilution:1,source:{a:4},fusion:{},
    lines:[{law:'symmetry',score:1,gain:1.95,active:true,ids:['a']}]}
  const html=renderToStaticMarkup(<PaintAnalysis result={result}/>)
  expect(html).toContain(t('coating.regionsPending'))
  expect(html).not.toContain('paint-law-group');expect(html).not.toContain('×4.000')
})
it.each(['zh-CN','en-US'] as const)('links shared cost help to the quota section and shows the unused alternative in %s',locale=>{
  setLocale(locale)
  const help = vi.spyOn(tips, 'Help')
  const result:PaintResult={version:1,complete:true,used:8,budget:8,dilution:1,source:{c:1.15},fusion:{},usage:{core:8},
    lines:[{law:'coreRegion',score:1,gain:0,active:true,reason:'alternative',ids:['s1']}]}
  const html=renderToStaticMarkup(<PaintAnalysis result={result}/>)
  const note = t('coating.usage.note')
  expect(html).toContain('data-paint-usage')
  expect(html).toContain('data-wiki-section="coating.usage.note"')
  expect(help.mock.calls.map(([props]) => props)).toContainEqual(expect.objectContaining({
    title: t('coating.usage'), article: 'coating', section: 'coating.usage.note', children: note,
  }))
  const quota = WIKI_ENTRIES.find(entry => entry.id === 'coating')?.sections.find(section => section.id === 'quota')
  expect(quota?.blocks.map(wikiBlockText).join('\n')).toContain(note)
  expect(html).toContain(t('coating.reason.alternative'))
  expect(html).not.toContain('coating.reason.alternative<')
})
it.each(['zh-CN','en-US'] as const)('distinguishes shortened evidence from incomplete settlement in %s',locale=>{
  setLocale(locale)
  const result:PaintResult={version:1,complete:true,linesTruncated:true,used:1,budget:48,dilution:1,source:{c1:1.15},fusion:{},lines:[]}
  const html=renderToStaticMarkup(<PaintAnalysis result={result}/>)
  expect(html).toContain(t('coating.detailsLimited'))
  expect(html).not.toContain(t('coating.unfinished'))
  expect(html).toContain(t('coating.sourceSummary',{n:1,range:'×1.150'}))
})
