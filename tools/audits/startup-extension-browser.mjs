// Uses a dedicated fixture origin and fresh contexts; never touches player saves.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const output=resolve(process.argv[2]??'F:/temp/codex/startup-extension-20261021')
mkdirSync(output,{recursive:true})
const browser=await chromium.launch({channel:'msedge',headless:true})
const checks=[],reported=[]
const check=(name,value)=>{assert.ok(value,name);checks.push(name)}
try{
  for(const scenario of ['extension','optional-script','resize-observer','render','effect','async','timeout']){
    const context=await browser.newContext(),page=await context.newPage()
    page.on('pageerror',error=>reported.push({scenario,message:error.message,stack:error.stack}))
    await page.goto(`http://127.0.0.1:3214/tests/fixtures/startup-guard.html?case=${scenario}`)
    if(['extension','optional-script','resize-observer'].includes(scenario)){
      await page.getByRole('button',{name:'Healthy interface 0',exact:true}).waitFor()
      if(scenario==='optional-script')await page.getByText('Optional script failed: true',{exact:true}).waitFor()
      if(scenario==='resize-observer')await page.waitForFunction(()=>document.body.dataset.resizeNotice)
      if(scenario==='extension'){
        await page.evaluate(()=>{
          const script=document.createElement('script')
          script.textContent=`try { throw new Error('fixture runtime extension rejection') } catch(error) {
            window.dispatchEvent(new ErrorEvent('error',{error,filename:location.href})); Promise.reject(error);
          }\n//# sourceURL=chrome-extension://fixture/userscript.html`
          document.body.append(script);script.remove()
        })
        // Let the browser deliver the genuine unhandledrejection event.
        await page.waitForFunction(()=>performance.now()>500)
      }
      await page.getByRole('button',{name:'Healthy interface 0',exact:true}).click()
      check(`${scenario}: interface remains interactive`,await page.getByRole('button',{name:'Healthy interface 1',exact:true}).isVisible())
      check(`${scenario}: recovery hidden and runtime not stopped`,await page.evaluate(()=>document.getElementById('startup-status').hidden&&!document.body.dataset.stops))
      if(scenario==='extension'){
        await page.screenshot({path:resolve(output,'extension-healthy.png')})
        // A game throwing frame followed by an extension caller must still fail.
        await page.evaluate(()=>{
          const error=new Error('fixture game failure with extension caller')
          error.stack=`Error: ${error.message}\n    at run (${location.origin}/assets/game.js:1:2)\n    at chrome-extension://fixture/caller.js:3:4`
          Promise.reject(error)
        })
        await page.getByRole('heading',{name:'游戏运行中断',exact:true}).waitFor()
        check('game rejection with extension caller: recovery and stop preserved',await page.evaluate(()=>document.body.dataset.stops==='1'&&document.getElementById('ui').inert))
      }
    }else{
      await page.locator('#startup-status[role="alert"]').waitFor()
      check(`${scenario}: genuine failure still stops runtime`,await page.evaluate(()=>document.body.dataset.stops==='1'&&document.getElementById('ui').hidden))
    }
    await context.close()
  }
  check('native extension errors remain reported by the browser',reported.some(row=>row.message==='fixture native extension error'))
  check('extension promise rejections remain reported by the browser',reported.some(row=>row.message==='fixture runtime extension rejection'))
  writeFileSync(resolve(output,'browser.json'),JSON.stringify({checks,reported},null,2)+'\n')
  console.log(JSON.stringify({passed:checks.length,output}))
}finally{await browser.close()}
