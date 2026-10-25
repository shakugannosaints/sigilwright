import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5200'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-wiki-terminology-20261026')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const browser = await chromium.launch({ channel:'msedge',headless:true,args:['--mute-audio'] })
const context = await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'})
await silenceBrowserContext(context)
const page = await context.newPage(), errors = [], checks = []
page.on('pageerror',error=>errors.push(error.message))
const check=(label,ok,detail)=>{assert.ok(ok,`${label}: ${JSON.stringify(detail)}`);checks.push(label)}
let result
try {
  await page.goto(base,{waitUntil:'networkidle'})
  await page.getByRole('button',{name:'开始',exact:true}).click()
  await page.locator('.studio-stage').waitFor()
  await page.evaluate(async()=>{await(await import('/src/ui/runtime.ts')).initializeSaves()})
  await page.waitForFunction(async()=>!(await import('/src/ui/runtime.ts')).saveIsBusy())
  result = await page.evaluate(async()=>{
    const runtime=await import('/src/ui/runtime.ts'),{Game}=await import('/src/core/economy/game.ts'),{R}=await import('/src/core/registry/index.ts')
    const {useUI}=await import('/src/ui/store.ts'),{setLocale,t}=await import('/src/i18n/index.ts')
    const {WIKI_ENTRIES}=await import('/src/ui/codex/wikiCatalog.ts'),{wikiEntryText,wikiBlockText,wikiGlossary}=await import('/src/ui/codex/wikiText.ts')
    const {GLOSSARY,glossaryParts}=await import('/src/ui/kit/glossary.ts'),{referenceTargetForTerm}=await import('/src/ui/codex/wikiReference.ts')
    const {mechanismReferences}=await import('/src/ui/codex/mechanismReference.ts'),{serialize}=await import('/src/core/save/save.ts')
    const {PAINT_STARS,applyPaintStar}=await import('/src/core/paint/stars.ts')
    runtime.stopLoop()
    useUI.getState().setSettings({guide:false,music:0,sfx:0,geometrySound:false,reduceMotion:true,performanceWarnings:false})
    const inventory=[],findings=[]
    let samples=0
    for(const named of R.named.all())if(named.sample){const sample=named.sample;named.sample=()=>{samples++;return sample()}}
    for(const phase of ['fresh','complete']){
      const g=new Game()
      if(phase==='complete'){
        g.state.ward=6;Object.assign(g.state.flags,{ending:1,altar:1,'milestone.unityRecovery':1})
        Object.assign(g.state.life,{reforges:1,ascensions:1,unities:2})
        g.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
        g.state.stars=R.stars.all().map(s=>s.id);g.state.upgrades=Object.fromEntries(R.upgrades.all().map(u=>[u.id,1]))
        for(const star of PAINT_STARS)applyPaintStar(g.state,star.id)
        g.state.named=Object.fromEntries(R.named.all().map(n=>[n.id,1]))
        for(const rule of R.rules.all())g.state.rules[rule.id]='mastered'
        for(const named of R.leyNamed.all())g.state.flags['ley.'+named.id]=1
      }
      g.invalidate();if(!runtime.replaceGame(g))throw new Error('Could not install terminology fixture');runtime.stopLoop()
      const before=serialize(g.state)
      for(const locale of ['zh-CN','en-US']){
        setLocale(locale)
        const terms=wikiGlossary().map(entry=>({id:entry.id,nameKey:entry.nameKey,bodyKey:entry.bodyKey,name:entry.name,aliases:entry.aliases,body:entry.body,target:referenceTargetForTerm(entry.id)}))
        const articles=WIKI_ENTRIES.map(entry=>({id:entry.id,title:t(entry.title),text:wikiEntryText(entry),sections:entry.sections.map(section=>({
          id:section.id,title:t(section.title),blocks:section.blocks.map(block=>({kind:block.kind,key:'key'in block?block.key:undefined,
            text:wikiBlockText(block),entries:block.kind==='reference'?mechanismReferences(block.source):undefined,
            terms:block.kind==='glossary'?wikiGlossary(block.ids).map(e=>e.id):undefined})),
        }))}))
        for(const term of terms){
          const actual=glossaryParts(term.name).flatMap(part=>part.entry?[part.entry.id]:[])
          if(JSON.stringify(actual)!==JSON.stringify([term.id]))findings.push({phase,locale,kind:'roundtrip',id:term.id,name:term.name,actual})
          const article=articles.find(article=>article.id===term.target.id)
          if(!article||term.target.section&&!article.sections.some(section=>section.id===term.target.section||section.blocks.some(block=>block.entries?.some(e=>e.id===term.target.section))))findings.push({phase,locale,kind:'target',id:term.id,target:term.target})
          if(/\{[\w-]+\}/.test(term.body))findings.push({phase,locale,kind:'unresolved',id:term.id,body:term.body})
        }
        const aliasMap=new Map()
        for(const term of GLOSSARY)for(const alias of term.aliases){const key=alias.toLocaleLowerCase();const ids=aliasMap.get(key)??new Set();ids.add(term.id);aliasMap.set(key,ids)}
        for(const [alias,ids] of aliasMap)if(ids.size>1)findings.push({phase,locale,kind:'alias',alias,ids:[...ids]})
        for(const article of articles)if(/\{[\w-]+\}/.test(article.text))findings.push({phase,locale,kind:'article-placeholder',id:article.id})
        inventory.push({phase,locale,terms,articles})
      }
      if(serialize(g.state)!==before){
        const changes=[]
        const compare=(a,b,path='')=>{if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const key of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[key],b[key],path+'.'+key)}else changes.push({path,before:a,after:b})}
        compare(JSON.parse(before),JSON.parse(serialize(g.state)))
        findings.push({phase,kind:'state-mutated',changes})
      }
    }
    return {inventory,findings,samples}
  })
  await writeFile(path.join(out,'inventory.json'),JSON.stringify(result,null,2))
  for(const item of result.inventory){
    const lines=[`# ${item.phase} ${item.locale}`,`Terms: ${item.terms.length}; articles: ${item.articles.length}`,
      ...item.terms.flatMap(term=>[`\n## ${term.id} · ${term.name}`,term.body]),
      ...item.articles.flatMap(article=>[`\n# Article ${article.id} · ${article.title}`,...article.sections.flatMap(section=>[
        `\n## ${section.id} · ${section.title}`,...section.blocks.filter(block=>!['reference','glossary','commands','example'].includes(block.kind)).map(block=>`${block.key??block.kind}: ${block.text}`),
      ])])]
    await writeFile(path.join(out,`${item.phase}-${item.locale}.md`),lines.join('\n'))
  }
  for(const [width,height,locale,fontScale] of [[1440,1000,'zh-CN',1],[390,844,'zh-CN',1],[320,568,'en-US',1.5]]){
    await page.setViewportSize({width,height})
    const labels=await page.evaluate(async({locale,fontScale})=>{
      const {useUI}=await import('/src/ui/store.ts'),{t}=await import('/src/i18n/index.ts')
      useUI.getState().setSettings({locale,fontScale})
      useUI.setState({modal:null,toasts:[]});useUI.getState().setView('library')
      return {mechanism:t('wiki.ui.mechanism')}
    },{locale,fontScale})
    async function open(id,section){
      await page.evaluate(async target=>(await import('/src/ui/codex/wikiReference.ts')).openWiki(target),{id,section})
      await page.locator('#calculation-'+id).waitFor()
      await page.waitForFunction(async()=>!(await import('/src/ui/codex/wikiReference.ts')).useWikiReference.getState().target)
    }
    for(const [term,source] of [['studio','orientation'],['workshop','generator'],['furnace','node-reference'],['resonanceBase','generator'],['productionBase','generator'],['secondary','node-reference'],['tertiary','node-reference']]){
      await open(source)
      await page.locator(`[data-glossary-term="${term}"]`).first().click()
      const definition=page.locator('#wiki-term-'+term).locator('..')
      await definition.waitFor()
      await page.waitForFunction(term=>document.activeElement?.id==='wiki-term-'+term,term)
      const expected=await page.evaluate(async term=>{
        const {GLOSSARY}=await import('/src/ui/kit/glossary.ts'),{referenceTargetForTerm}=await import('/src/ui/codex/wikiReference.ts')
        return {body:GLOSSARY.find(entry=>entry.id===term).body,target:referenceTargetForTerm(term)}
      },term)
      check(`${width}: ${term} opens its canonical definition`,(await definition.textContent()).includes(expected.body))
      await definition.getByRole('button',{name:labels.mechanism,exact:true}).click()
      await page.locator('#calculation-'+expected.target.id).waitFor()
      await page.waitForFunction(async()=>!(await import('/src/ui/codex/wikiReference.ts')).useWikiReference.getState().target)
      const anchor=expected.target.section?'wiki-'+expected.target.id+'-'+expected.target.section:undefined
      if(anchor)await page.waitForFunction(id=>document.activeElement?.id===id,anchor)
      const active=await page.evaluate(()=>document.activeElement?.id)
      check(`${width}: ${term} reaches its mechanism`,!anchor||active===anchor,{expected:anchor,active})
      check(`${width}: ${term} navigation preserves example consent`,await page.locator('.wiki-code,[data-wiki-diagram]').count()===0)
    }
    for(const article of ['generator','node-reference']){
      await open(article,article==='generator'?'calculation':'elements')
      const bounds=await page.locator('.wiki-reader').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}))
      check(`${width}: ${article} preserves reading width`,bounds.scroll<=bounds.client+1,bounds)
      await page.screenshot({path:path.join(out,`${locale}-${width}-${article}.png`)})
    }
  }
  console.log(JSON.stringify({out,counts:result.inventory.map(i=>({phase:i.phase,locale:i.locale,terms:i.terms.length,articles:i.articles.length})),checks:checks.length,findings:result.findings,samples:result.samples,errors}))
  assert.equal(errors.length,0,'uncaught browser errors')
  assert.equal(result.samples,0,'indexing must preserve example consent')
  assert.equal(result.findings.length,0,'terminology findings')
}catch(error){
  await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{})
  await writeFile(path.join(out,'failure.html'),await page.content()).catch(()=>{})
  throw error
}finally{
  await writeFile(path.join(out,'results.json'),JSON.stringify({realDevices:0,counts:result?.inventory.map(i=>({phase:i.phase,locale:i.locale,terms:i.terms.length,articles:i.articles.length})),checks,findings:result?.findings,samples:result?.samples,errors},null,2))
  await browser.close()
}
