/** Installed Edge review of native geometry, ledger and method ablation UI. */
import {chromium} from 'playwright'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const base=process.argv[2]??'http://127.0.0.1:3022',preview=process.argv[3]
const out=resolve('docs/reviews/2026-10-11/processing-methods'),temp='F:/temp/codex/sigilwright-processing-methods/browser'
mkdirSync(temp,{recursive:true});process.env.TEMP=temp;process.env.TMP=temp
const native=JSON.parse(readFileSync(resolve(out,'results.json'),'utf8')),errors=[],states=[],numeric=[],inline=[]
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'})
try{
  const page=await browser.newPage({viewport:{width:1280,height:950}});page.on('pageerror',e=>errors.push(e.message))
  await page.goto(base+'/docs/reviews/2026-10-11/processing-methods/gallery.html',{waitUntil:'networkidle'})
  const comparison=await page.evaluate(()=>window.__methodResults.rows.map(row=>({id:row.id,full:window.values(row,4,''),off:window.__methodResults.methods.map(m=>({method:m.id,...window.values(row,4,m.id)}))})))
  for(const row of comparison){const r=native.rows.find(r=>r.id===row.id);assert.ok(r)
    assert.ok(Math.abs(row.full.E-r.E)<1e-7&&Math.abs(row.full.Y-r.Y)<1e-7)
    for(const q of row.off){const a=r.ledger.find(m=>m.id===q.method);assert.ok(Math.abs(q.E-a.withoutE)<1e-7&&Math.abs(q.Y-a.withoutY)<1e-7);numeric.push({id:r.id,method:q.method})}
  }
  for(const gate of native.gates){const actual=await page.evaluate(g=>window.values(window.__methodResults.rows.find(r=>r.id===g.id),g.stage,''),gate);assert.ok(Math.abs(actual.E-gate.E)<1e-7&&Math.abs(actual.Y-gate.Y)<1e-7);numeric.push({id:gate.id,stage:gate.stage})}
  const routes=[...new Set(native.rows.map(r=>r.route))]
  for(const width of [1280,360,320]){
    await page.setViewportSize({width,height:950})
    for(const route of routes){
      await page.getByRole('button',{name:route,exact:true}).click()
      await page.locator('#stage').selectOption('4');await page.locator('#method').selectOption('');await page.locator('#off').uncheck()
      const state=await page.evaluate(()=>{
        const rows=window.__methodResults.rows.filter(r=>r.route===document.getElementById('route-name').textContent),articles=[...document.querySelectorAll('#drawings article')]
        return {count:articles.length,expected:rows.length,overflow:document.documentElement.scrollWidth>innerWidth+1,correct:articles.every((a,i)=>a.querySelector('.metrics').textContent.includes(rows[i].E.toFixed(3))&&a.querySelector('.metrics').textContent.includes(rows[i].Y.toFixed(3))),fit:articles.every(a=>{const b=a.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1}),geometry:articles.every(a=>[...a.querySelectorAll('.drawing path')].every(p=>{const b=p.getBBox();return b.x>=-1.04&&b.y>=-1.04&&b.x+b.width<=1.04&&b.y+b.height<=1.04}))}
      })
      assert.equal(state.count,state.expected);assert.ok(!state.overflow&&state.correct&&state.fit&&state.geometry,JSON.stringify({width,route,state}));states.push({width,route,...state})
      for(const stage of ['0','1','2','3']){await page.locator('#stage').selectOption(stage);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))}
      await page.locator('#stage').selectOption('4')
      for(const method of ['incircle','partition','spiral']){
        await page.locator('#method').selectOption(method);await page.locator('#off').check()
        const r=await page.evaluate(()=>{const data=window.__methodResults,method=document.getElementById('method').value;return [...document.querySelectorAll('#drawings article')].every(a=>{const row=data.rows.find(r=>r.id===a.dataset.id),v=window.values(row,4,method);return a.querySelector('.metrics').textContent.includes(v.E.toFixed(3))&&a.querySelector('.metrics').textContent.includes(v.Y.toFixed(3))})});assert.ok(r)
        states.push({width,route,method,off:true});await page.locator('#off').uncheck()
      }
      await page.locator('#method').selectOption('');await page.locator('#drawings details').evaluateAll(ds=>ds.forEach(d=>d.open=true));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.locator('#drawings details').evaluateAll(ds=>ds.forEach(d=>d.open=false))
      if(width===1280&&['复合花印','复杂组合','优化候选','内切与承接','共点与多孔'].includes(route))await page.screenshot({path:resolve(out,route+'.png'),fullPage:true})
      if(width===360&&route==='复合花印')await page.screenshot({path:resolve(out,'mobile.png'),fullPage:true})
    }
  }
  if(preview)for(const theme of ['light','dark'])for(const width of [780,360,320]){
    await page.setViewportSize({width,height:1050});await page.emulateMedia({colorScheme:theme});await page.goto(pathToFileURL(resolve(preview)).href,{waitUntil:'load'})
    const frame=page.frames().find(f=>f!==page.mainFrame());assert.ok(frame)
    const root=frame.locator('#processing-method-library')
    for(const route of routes){
      await root.locator('[data-route]').selectOption({label:route})
      const group=native.rows.filter(r=>r.route===route)
      for(let index=0;index<group.length;index++){
        if(index)await root.locator('[data-next]').click()
        await root.locator('[data-method]').selectOption('');assert.equal(await root.locator('[data-off]').isChecked(),false)
        const row=group[index];assert.equal(await root.locator('[data-name]').textContent(),row.name)
        assert.ok((await root.locator('[data-speed]').textContent()).includes(row.E.toFixed(3))&&(await root.locator('[data-yield]').textContent()).includes(row.Y.toFixed(3)))
        const method=row.ledger.find(m=>m.deltaE>.005)?.id??'incircle';await root.locator('[data-method]').selectOption(method);await root.locator('[data-off]').check()
        const expected=row.ledger.find(m=>m.id===method)
        assert.ok((await root.locator('[data-speed]').textContent()).includes(expected.withoutE.toFixed(3))&&(await root.locator('[data-yield]').textContent()).includes(expected.withoutY.toFixed(3)))
        const layout=await frame.evaluate(()=>{
          const root=document.getElementById('processing-method-library'),svg=root.querySelector('[data-drawing]'),box=svg.getBoundingClientRect()
          return {overflow:document.documentElement.scrollWidth>innerWidth+1,fit:[...root.querySelectorAll('button,select,figcaption,[data-speed],[data-yield],[data-laws]')].every(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth+1}),geometry:[...svg.querySelectorAll('path,.ward')].every(p=>{const b=p.getBoundingClientRect();return b.left>=box.left-.5&&b.right<=box.right+.5&&b.top>=box.top-.5&&b.bottom<=box.bottom+.5})}
        });assert.ok(!layout.overflow&&layout.fit&&layout.geometry,JSON.stringify({theme,width,route,index,layout}));inline.push({theme,width,id:row.id,method,...layout})
      }
    }
    if(width===780){await root.locator('[data-route]').selectOption({label:'优化候选'});await root.locator('[data-next]').click();await root.locator('[data-method]').selectOption('');await page.screenshot({path:resolve(out,'inline-'+theme+'.png'),fullPage:true})}
  }
  assert.deepEqual(errors,[])
  writeFileSync(resolve(out,'browser.json'),JSON.stringify({browser:'Installed Edge, headless',states,numeric,inline,errors},null,2)+'\n')
  console.log('Verified',states.length,'gallery states;',numeric.length,'numeric ablations;',inline.length,'inline states; errors',errors.length)
}finally{await browser.close()}
