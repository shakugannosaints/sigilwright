/** Actual App acceptance for spatial research, painting and blueprint flow. */
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const url=process.env.SPATIAL_GAME_URL??'http://127.0.0.1:3022/tests/fixtures/ink-spatial.html';
const out=resolve('docs/reviews/2026-10-11/processing-spatial-game');mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const errors=[],checks=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'networkidle'});
 const ready=async()=>{await page.locator('[data-processing-factor]').waitFor();await page.waitForFunction(()=>Number.isFinite(window.inkSpatialFixture?.report().E)&&window.inkSpatialFixture.report().E>0);};
 const paintReady=async()=>{
  await page.waitForTimeout(250);
  await page.waitForFunction(()=>!document.querySelector('[data-nested-renderer="studio-worker"][data-state="pending"], [data-nested-renderer="studio-worker"][data-state="refining"], [data-nested-renderer="studio-worker"][data-state="error"]'));
  const pixels=await page.evaluate(()=>[...document.querySelectorAll('[data-nested-renderer="studio-worker"] canvas')].reduce((n,c)=>{
   const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<data.length;i+=4)if(data[i])n++;return n;
  },0));
  if(await page.locator('[data-nested-renderer="studio-worker"]').count())assert.ok(pixels>1000);
 };
 await ready();
 const ids=await page.evaluate(()=>Object.keys(window.inkSpatialFixture.ids));
 for(const id of ids){
  await page.evaluate(id=>window.inkSpatialFixture.load(id),id);await ready();
  const r=await page.evaluate(()=>window.inkSpatialFixture.report());
  assert.ok(r.E>0&&r.Y>1&&r.laws.length===4);assert.equal(await page.locator('[data-processing-spatial-law]').count(),4);
  checks.push({case:'native construction '+id,...r});
 }
 await page.evaluate(()=>window.inkSpatialFixture.load('phase-0'));await ready();const aligned=await page.evaluate(()=>window.inkSpatialFixture.report());
 await page.evaluate(()=>window.inkSpatialFixture.load('phase-0.5'));await ready();const opposed=await page.evaluate(()=>window.inkSpatialFixture.report());
 assert.ok(opposed.Y>aligned.Y&&opposed.E<aligned.E);checks.push({case:'same geometry has speed/yield phase tradeoff',aligned,opposed});
 for(let stage=0;stage<=4;stage++){
  await page.evaluate(s=>window.inkSpatialFixture.setStage(s),stage);await ready();
  await page.waitForFunction(s=>document.querySelectorAll('[data-processing-spatial-law]').length===s,stage);
  const r=await page.evaluate(()=>window.inkSpatialFixture.report());assert.equal(r.stage,stage);assert.equal(await page.locator('[data-processing-spatial-law]').count(),stage);
  checks.push({case:'real research gate '+stage,E:r.E,Y:r.Y});
 }
 await page.evaluate(()=>{window.inkSpatialFixture.setStage(4);window.inkSpatialFixture.load('旋叶编织-rich')});await ready();
 await page.locator('[data-processing-spatial-law="weave"] button').click();
 const focused=await page.evaluate(()=>{const s=window.inkSpatialFixture.studio.getState();return {count:s.focusShapes?.length??0,valid:s.focusShapes?.every(id=>s.doc.shapes.some(shape=>shape.id===id))}});
 assert.ok(focused.count>=6&&focused.valid);checks.push({case:'spatial evidence locates real participating shapes',...focused});
 await page.evaluate(()=>window.inkSpatialFixture.studio.getState().set({focusShapes:undefined}));
 await paintReady();
 await page.screenshot({path:resolve(out,'studio-leaf.png')});
 const free=await page.evaluate(async()=>{
  const f=window.inkSpatialFixture,{paintInterval}=await import('/src/core/ink/pigment.ts'),s=f.studio.getState();
  const doc={...s.doc,shapes:s.doc.shapes.map((shape,i)=>i?shape:paintInterval(shape,0,.1,{wind:1}))};
  f.game.setNodeCfg(f.nodes.fire,{auto:0});f.game.setNodeCfg(f.nodes.water,{auto:0});f.game.setNodeCfg(f.nodes.mixer,{auto:0});
  const bill=f.game.inkEditBill(s.doc,doc),before=f.game.state.res['ink.wind'].toNumber();s.commit(doc,[]);return {bill,before};
 });await ready();
 assert.equal(await page.evaluate(()=>window.inkSpatialFixture.game.state.res['ink.wind'].toNumber()),free.before);
 await page.locator('[data-guide="save"]').click();await ready();
 const after=await page.evaluate(()=>window.inkSpatialFixture.game.state.res['ink.wind'].toNumber());assert.ok(Math.abs(after-free.before+free.bill['ink.wind'])<1e-6);
 checks.push({case:'actual preview is free; save pays dye once',...free,after});
 await page.evaluate(()=>{const f=window.inkSpatialFixture;for(const id of [f.nodes.fire,f.nodes.water,f.nodes.mixer])f.game.setNodeCfg(id,{auto:1});f.setMaterials('stock')});
 const roundtrip=await page.evaluate(async()=>{
  const f=window.inkSpatialFixture,{Game}=await import('/src/core/economy/game.ts'),{importSave}=await import('/src/core/save/save.ts'),{analyzeProcessing}=await import('/src/core/ink/processing.ts');
  const code=f.export(),g=new Game(importSave(code)),node=g.state.blueprint.nodes.find(n=>n.id===f.nodes.mixer),a=analyzeProcessing(g.state.designs[node.design].doc,'steam',g.ctx());
  return {code,actual:f.report(),restored:{E:a.factor,Y:a.yield,rate:g.productionFor().devices.get(node.id).rate.toNumber()}};
 });
 assert.ok(Math.abs(roundtrip.actual.E-roundtrip.restored.E)<1e-7);assert.ok(Math.abs(roundtrip.actual.Y-roundtrip.restored.Y)<1e-7);assert.ok(Math.abs(roundtrip.actual.rate-roundtrip.restored.rate)<1e-7);
 writeFileSync(resolve(out,'formal-spatial-save.txt'),roundtrip.code+'\n');checks.push({case:'native save restores actual research, pigment, assignment and production',actual:roundtrip.actual,restored:roundtrip.restored});
 for(const mode of ['supply','scarce']){
  const r=await page.evaluate(mode=>{const f=window.inkSpatialFixture;f.setMaterials(mode);return f.report()},mode);
  assert.ok(r.rate>=0&&r.rate<=r.capacity+1e-7);checks.push({case:'zero stock material flow '+mode,...r});
 }
 await page.evaluate(()=>{window.inkSpatialFixture.setMaterials('stock');window.inkSpatialFixture.showBlueprint()});
 await page.locator('[data-device-processing-factor]').first().waitFor();await page.waitForTimeout(600);await page.screenshot({path:resolve(out,'blueprint.png')});
 checks.push({case:'native blueprint and device cards visible'});
 for(const locale of ['zh-CN','en-US']){
  await page.evaluate(l=>{const f=window.inkSpatialFixture;f.ui.getState().setSettings({locale:l,fontScale:1.5});f.load('多心镶嵌-scarce')},locale);await ready();
  const panel=page.getByTestId('processing-analysis'),bounds=await panel.evaluate(el=>({width:el.clientWidth,content:el.scrollWidth}));assert.ok(bounds.content<=bounds.width+1);
  await paintReady();
  await panel.locator('.processing-body').evaluate(el=>{el.scrollTop=el.scrollHeight});await page.screenshot({path:resolve(out,`analysis-${locale}-150.png`)});
  await panel.locator('.processing-body>button').last().click();await page.locator('[data-wiki-entry="ink-processing"]').click();
  const article=page.locator('#wiki-ink-processing-spatial').locator('..');await article.waitFor();await article.evaluate(el=>el.scrollIntoView({block:'start'}));
  const text=await article.innerText();assert.ok(!/\{[a-zA-Z]/.test(text));assert.ok(text.includes('0.9')&&text.includes('4.5')&&text.includes('2.5'));
  await page.screenshot({path:resolve(out,`wiki-${locale}-150.png`)});checks.push({case:'localized analysis and WIKI '+locale,bounds,text});
 }
 await page.evaluate(()=>{const f=window.inkSpatialFixture;f.ui.getState().setSettings({locale:'zh-CN',fontScale:1});f.load('旋叶编织-rich')});await ready();
 await page.setViewportSize({width:390,height:844});await page.locator('[data-sheet="studio"] .m-sheet-tab').click();
 await page.waitForTimeout(250);
 const panel=page.getByTestId('processing-analysis');await panel.evaluate(el=>{el.scrollTop=el.scrollHeight});
 const bounds=await panel.boundingBox(),link=await panel.locator('.processing-body>button').last().boundingBox();assert.ok(link.y>=bounds.y&&link.y+link.height<=bounds.y+bounds.height+1);
 await page.screenshot({path:resolve(out,'mobile.png')});checks.push({case:'mobile spatial analysis scrolls to WIKI'});
 assert.deepEqual(errors,[]);writeFileSync(resolve(out,'browser.json'),JSON.stringify({url,checks,errors},null,2)+'\n');console.log(JSON.stringify({checks:checks.length,errors,out}));
}finally{await browser.close();}
