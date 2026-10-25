import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium, webkit } from 'playwright'
import { silenceBrowserContext } from '../../scripts/browser-test-audio.mjs'

const base = process.argv[2] ?? 'http://127.0.0.1:5198'
const out = path.resolve(process.argv[3] ?? 'F:/temp/codex/sigilwright-wiki-search-20261025')
await mkdir(out, { recursive: true })
process.env.TEMP = process.env.TMP = process.env.TMPDIR = out
const engine = process.env.WIKI_ENGINE ?? 'chromium'
const browser = engine === 'webkit' ? await webkit.launch({ headless: true }) : await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio'] })
const sizes = [[1440,1000,false,'zh-CN',1],[390,844,true,'zh-CN',1],[320,568,true,'en-US',1.5]]
const checks = [], errors = []
let currentPage
const check = (label, ok, detail) => { assert.ok(ok, `${label}: ${JSON.stringify(detail)}`); checks.push(label) }
try {
  for (const [width,height,touch,locale,fontScale] of sizes) {
    const context = await browser.newContext({ viewport:{width,height},hasTouch:touch,isMobile:touch,reducedMotion:'reduce' })
    await silenceBrowserContext(context)
    const page = currentPage = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base, { waitUntil:'networkidle' })
    await page.getByRole('button', { name:'开始',exact:true }).click()
    await page.locator('.studio-stage').waitFor()
    await page.evaluate(async () => { const runtime = await import('/src/ui/runtime.ts'); await runtime.initializeSaves() })
    await page.waitForFunction(async () => !(await import('/src/ui/runtime.ts')).saveIsBusy())
    const labels = await page.evaluate(async ({locale,fontScale}) => {
      const runtime = await import('/src/ui/runtime.ts'), {Game} = await import('/src/core/economy/game.ts')
      const {useUI} = await import('/src/ui/store.ts'), {t} = await import('/src/i18n/index.ts')
      const {WIKI_ENTRIES} = await import('/src/ui/codex/wikiCatalog.ts'), wiki = await import('/src/ui/codex/wikiReference.ts')
      const {serialize} = await import('/src/core/save/save.ts')
      runtime.stopLoop(); assertReplace()
      function assertReplace() { if (!runtime.replaceGame(new Game())) throw new Error('Could not install search fixture') }
      runtime.stopLoop()
      useUI.getState().setSettings({locale,fontScale,guide:false,reduceMotion:true,performanceWarnings:false,music:0,sfx:0,geometrySound:false})
      useUI.setState({modal:null,toasts:[]}); useUI.getState().setView('library')
      window.wikiSearchQA = {runtime,useUI,wiki,signature:()=>serialize(runtime.game.state)}
      window.wikiSearchBefore = window.wikiSearchQA.signature()
      const title = id => t(WIKI_ENTRIES.find(entry=>entry.id===id).title)
      return { desargues:t('ley.named.desargues'),grid:t('ley.named.grid'),rings:t('named.c.rings'),
        body:t('named.c.rings.desc').slice(-18).replace(/[。.]$/,''),inline:t('wiki.named.recognition').slice(0,locale==='zh-CN'?10:25),
        overlap:title('overlap'),named:title('named-reference'),termIndex:title('term-index') }
    }, {locale,fontScale})
    async function local(query, article) {
      await page.locator('.wiki-search input').fill(query)
      await page.locator(`[data-wiki-result="${article}"]`).click()
      await page.locator(`#calculation-${article} [data-wiki-search-hit]`).waitFor()
      await page.waitForFunction(() => !window.wikiSearchQA.wiki.useWikiReference.getState().target
        && document.activeElement?.hasAttribute('data-wiki-search-hit') && document.querySelector('.wiki-search input').value==='')
    }
    async function position(label, expected, kind = 'text') {
      const result = await page.locator('[data-wiki-search-hit]').evaluate(element => {
        const r = element.getBoundingClientRect(), reader = document.querySelector('.wiki-reader').getBoundingClientRect()
        const registry = CSS.highlights?.get('wiki-search')
        const ranges = registry ? [...registry].map(range => ({ text:range.toString(), top:range.getBoundingClientRect().top,bottom:range.getBoundingClientRect().bottom })) : []
        return { text:element.textContent,kind:element.dataset.wikiSearchHit,focused:document.activeElement===element,
          top:r.top,bottom:r.bottom,readerTop:reader.top,readerBottom:reader.bottom,ranges,scroll:document.querySelector('.wiki-reader').scrollTop }
      })
      const marked = result.ranges[0] ?? result
      check(`${width}: ${label}`, result.kind===kind && result.focused && result.text.includes(expected)
        && marked.top >= result.readerTop - 2 && marked.bottom <= result.readerBottom + 2, result)
      if (kind==='text') check(`${width}: matching word has a native text highlight`, result.ranges.length>0, result)
      return result
    }

    await local(labels.desargues, 'ley')
    const deep = await position('local search locates the named configuration', labels.desargues)
    check(`${width}: search scrolls beyond the article directory`,deep.scroll>500,deep)
    check(`${width}: navigating a match keeps examples concealed`,await page.locator('.wiki-code,[data-wiki-diagram]').count()===0)
    await page.screenshot({path:path.join(out,`${engine}-${width}-named.png`)})
    await local(labels.grid, 'ley')
    const earlier = await position('a second hit in the current article relocates correctly', labels.grid)
    check(`${width}: repeated same-article navigation changes position`,earlier.scroll<deep.scroll)
    await local(labels.body, 'named-reference')
    await position('a body-only phrase locates its paragraph', labels.body)
    check(`${width}: precise prose navigation reaches the curio entry`,await page.locator('[data-wiki-search-hit]').evaluate(el=>el.closest('.wiki-definition')?.querySelector('h3')?.id==='wiki-named-named.c.rings'))
    await page.screenshot({path:path.join(out,`${engine}-${width}-prose.png`)})
    await local(labels.inline, 'named-reference')
    await position('a phrase spanning glossary links retains its full text range', labels.inline)
    await page.evaluate(() => { window.wikiOriginalHighlight=window.Highlight; window.Highlight=undefined })
    await local(labels.body, 'named-reference')
    check(`${width}: missing text highlight API retains a focused passage marker`,await page.locator('[data-wiki-search-hit]').evaluate((el,body)=>el.textContent.includes(body)&&document.activeElement===el,labels.body),labels.body)
    await page.evaluate(() => { window.Highlight=window.wikiOriginalHighlight })

    await local('0.2*i', 'console-loop')
    await position('hidden-only code locates its disclosure', '', 'example')
    check(`${width}: code search preserves explicit example consent`,await page.locator('.wiki-code').count()===0)
    await page.locator('[data-wiki-search-hit]').click()
    await page.locator('.wiki-code').first().waitFor()
    await local('0.2*i', 'console-loop')
    await position('an explicitly opened example can locate its actual code', '0.2*i')

    await page.keyboard.press('Control+f')
    await page.locator('.page-search input').fill(labels.body)
    await page.locator('.page-search-result').filter({hasText:labels.named}).first().click()
    await page.locator('#calculation-named-reference [data-wiki-search-hit]').waitFor()
    await position('global article results retain the query and locate prose',labels.body)
    await page.keyboard.press('Control+f')
    await page.locator('.page-search input').fill(labels.rings)
    await page.locator('.page-search-result').filter({hasText:labels.rings}).filter({hasText:labels.termIndex}).first().click()
    await page.locator('#calculation-term-index [data-wiki-search-hit]').waitFor()
    await position('global glossary results retain exact term focus', labels.rings)

    await page.locator('.wiki-search input').fill(labels.overlap)
    await page.locator('.wiki-search input').press('Enter')
    await page.locator('#calculation-overlap [data-wiki-search-hit]').waitFor()
    await position('Enter opens the top local result',labels.overlap)
    await page.locator('.wiki-toc a').last().click()
    check(`${width}: ordinary section navigation clears the old search marker`,await page.locator('[data-wiki-search-hit]').count()===0&&await page.evaluate(()=>!CSS.highlights?.has('wiki-search')))
    await page.locator('.wiki-search input').fill('[.*+?{}()\\')
    check(`${width}: literal punctuation query is handled safely`,await page.locator('.wiki-empty').count()===1)
    check(`${width}: reading and searching preserve the game state`,await page.evaluate(()=>window.wikiSearchQA.signature()===window.wikiSearchBefore))
    const bounds=await page.locator('.wiki-reader').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}))
    check(`${width}: search markers preserve narrow reading width`,bounds.scroll<=bounds.width+1,bounds)
    await context.close()
    console.log(JSON.stringify({width,locale,fontScale,checks:checks.length}))
  }
  check('no uncaught browser exceptions',errors.length===0,errors)
} catch (error) {
  try { await currentPage?.screenshot({path:path.join(out,engine+'-failure.png')});await writeFile(path.join(out,engine+'-failure.html'),await currentPage.content()) } catch {}
  throw error
} finally {
  await writeFile(path.join(out,engine+'-results.json'),JSON.stringify({engine,realDevices:0,sizes,checks,errors},null,2))
  await browser.close()
}
console.log(JSON.stringify({engine,checks:checks.length,errors,out}))
