import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const [base='http://127.0.0.1:5214',output='F:/temp/codex/sigilwright-save-compatibility']=process.argv.slice(2)
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true}),report={cases:[],errors:[]}
try{
 for(const mode of ['progress','restart']){
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage()
  page.on('pageerror',e=>report.errors.push(e.message))
  await page.goto(base+'/tests/fixtures/save-compatibility.html',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.saveCompatibilityFixture)
  const snapshot=()=>page.evaluate(()=>window.saveCompatibilityFixture.state())
  assert.equal((await snapshot()).canPlay,false)
  await page.getByRole('group',{name:'存档位 1',exact:true}).getByRole('button',{name:'兼容恢复',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'存档兼容恢复'}),preview=dialog.getByRole('button',{name:'分析并预览恢复结果'})
  if(mode==='progress'){
   await dialog.getByRole('radio',{name:/尝试恢复游戏进度/}).check()
   assert.equal(await preview.isDisabled(),true)
   await dialog.getByRole('checkbox',{name:/我接受旧进度/}).check()
  }
  await preview.click()
  await dialog.getByRole('button',{name:'保存恢复后的存档'}).waitFor({timeout:30000})
  assert.match(await dialog.innerText(),/可用阵图 1 幅/)
  assert.equal(await dialog.getByRole('combobox').inputValue(),'2')
  await dialog.getByRole('combobox').selectOption('1')
  assert.equal(await dialog.getByRole('button',{name:'保存恢复后的存档'}).isDisabled(),true)
  await dialog.getByRole('combobox').selectOption('2')
  assert.equal(await page.evaluate(async()=>await window.saveCompatibilityFixture.source()===window.saveCompatibilityFixture.original()),true)
  const previewState=await snapshot();assert.equal(previewState.slot,1);assert.equal(previewState.canPlay,false)
  if(mode==='restart'){
   await page.setViewportSize({width:390,height:844})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  }
  await page.screenshot({path:join(output,mode+'-preview.png')})
  await dialog.getByRole('button',{name:'保存恢复后的存档'}).click()
  await page.waitForFunction(()=>window.saveCompatibilityFixture.state().slot===2&&window.saveCompatibilityFixture.state().canPlay)
  let state=await snapshot()
  assert.deepEqual(state.designs,['d2'])
  assert.equal(state.res,mode==='progress'?'12345':'0')
  assert.equal(state.research.includes('r.square'),mode==='progress')
  assert.equal(state.research.includes('r.dimension.1'),false)
  assert.equal(state.heritage.exploration.named.retiredNamed,123)
  assert.equal(await page.evaluate(()=>window.saveCompatibilityFixture.archived()===window.saveCompatibilityFixture.original()),true)
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.saveCompatibilityFixture&&window.saveCompatibilityFixture.state().canPlay)
  state=await snapshot();assert.equal(state.slot,2);assert.deepEqual(state.designs,['d2'])
  assert.equal(await page.evaluate(async()=>await window.saveCompatibilityFixture.source()===window.saveCompatibilityFixture.original()),true)
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'导出原始档案 1',exact:true}).click()
  await (await download).saveAs(join(output,mode+'-original.txt'))
  if(mode==='progress'){
    const original=await page.evaluate(()=>window.saveCompatibilityFixture.original())
    await page.evaluate(()=>window.saveCompatibilityFixture.settings())
    const settings=page.getByRole('dialog')
    await settings.locator('input[type=file]:not([aria-label])').setInputFiles({name:'old-save.json',mimeType:'application/json',buffer:Buffer.from(original)})
    await page.getByRole('dialog',{name:'存档兼容恢复'}).waitFor()
    assert.equal((await snapshot()).slot,2)
    await page.getByRole('dialog').getByRole('button',{name:'关闭',exact:true}).click()
  }
  report.cases.push({mode,slot:state.slot,canPlay:state.canPlay,designs:state.designs,mana:state.res,archivedWorks:state.heritage.works.unavailable.length,skipped:state.heritage.report.skipped.length,originalUnchanged:true,previewDidNotWrite:true,occupiedSlotRequiresConfirmation:true,reload:true,originalExport:true,...(mode==='progress'?{fileImportRoutesToRecovery:true}:{})})
  await page.screenshot({path:join(output,mode+'-saved.png')})
  await context.close()
 }
 assert.deepEqual(report.errors,[])
 writeFileSync(join(output,'browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))
}finally{await browser.close()}
