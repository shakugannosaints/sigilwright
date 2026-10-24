/** Browser acceptance of the independent construction experiment. */
import {chromium} from 'playwright';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const url=process.env.SPATIAL_REVIEW_URL??'http://127.0.0.1:3022/docs/reviews/2026-10-11/processing-spatial/gallery.html';
const temp='F:/temp/codex/sigilwright-spatial/browser';mkdirSync(temp,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const errors=[],checks=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100},deviceScaleFactor:1});
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(url,{waitUntil:'networkidle'});
 assert.equal(await page.title(),'加工阵 · 空间构筑试验');
 const data=await page.evaluate(()=>({rows:window.trial.model.rows.map(r=>({id:r.id,route:r.route,searchId:r.searchId,control:r.control})),routes:[...new Set(window.trial.model.rows.map(r=>r.route))]}));
 for(const route of data.routes){
  await page.getByRole('button',{name:route,exact:true}).click();
  for(const r of data.rows.filter(r=>r.route===route)){
   await page.locator('#steps button[data-case="'+r.id+'"]').click();
   const state=await page.evaluate(()=>({id:window.trial.state.selected,title:document.getElementById('name').textContent,paths:document.querySelectorAll('#picture path.paint').length,rate:document.getElementById('rate').textContent,overflow:document.documentElement.scrollWidth>innerWidth}));
   assert.equal(state.id,r.id);assert.ok(state.title&&state.paths>0&&!state.rate.includes('NaN'));assert.equal(state.overflow,false);checks.push(r.id+' visible desktop');
  }
 }
 await page.getByRole('button',{name:'相位对照',exact:true}).click();
 await page.locator('#steps button[data-case="phase-0.5"]').click();
 const before=await page.locator('#yield').innerText();
 await page.getByLabel('计算规则').selectOption('oppositeOff');
 const after=await page.locator('#yield').innerText();
 assert.ok(Number(before)>Number(after));checks.push('turning off extra opposition reduces displayed material yield');
 await page.getByLabel('计算规则').selectOption('trial');
 await page.getByRole('button',{name:'基础墨充足',exact:true}).click();
 await page.getByRole('button',{name:'显示墨迹',exact:true}).click();assert.equal(await page.locator('#picture path.paint').count(),0);checks.push('native outline comparison');
 await page.getByRole('button',{name:'仅看轮廓',exact:true}).click();
 await page.getByRole('button',{name:'高亮孔域对应',exact:true}).click();assert.ok(await page.locator('#picture path.mark').count()>0);checks.push('real boundary proof highlights');
 await page.getByRole('button',{name:'清除高亮',exact:true}).click();
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出当前阵图',exact:true}).click();
 const saved=await download;await saved.saveAs(resolve(temp,'phase-design.txt'));assert.ok(readFileSync(resolve(temp,'phase-design.txt'),'utf8').startsWith('SWDP1.'));checks.push('actual native package download');
 const out=resolve('docs/reviews/2026-10-11/processing-spatial');
 await page.screenshot({path:resolve(out,'phase.png'),fullPage:true});
 const best=data.rows.find(r=>r.route==='圆花炼域'&&r.searchId&&!r.control);
 await page.getByRole('button',{name:'圆花炼域',exact:true}).click();await page.locator('#steps button[data-case="'+best.id+'"]').click();
 await page.getByRole('button',{name:'平衡供料',exact:true}).click();await page.screenshot({path:resolve(out,'overview.png'),fullPage:true});
 for(const [route,supply,name] of [['旋叶编织','基础墨充足','leaf'],['多心镶嵌','基础墨紧张','compound']]){
  await page.getByRole('button',{name:route,exact:true}).click();
  const candidate=data.rows.find(r=>r.route===route&&r.id.endsWith(route==='多心镶嵌'?'scarce':'balanced'));
  await page.locator('#steps button[data-case="'+candidate.id+'"]').click();await page.getByRole('button',{name:supply,exact:true}).click();
  await page.screenshot({path:resolve(out,name+'.png'),fullPage:true});
 }
 await page.setViewportSize({width:390,height:844});
 for(const route of data.routes){
  await page.getByRole('button',{name:route,exact:true}).click();
  const bounds=await page.evaluate(()=>{const art=document.getElementById('picture').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,artWidth:art.width,artBottom:art.bottom}});
  assert.equal(bounds.overflow,false);assert.ok(bounds.artWidth>200);checks.push(route+' accessible at 390px');
 }
 await page.screenshot({path:resolve(temp,'mobile.png'),fullPage:true});
 assert.deepEqual(errors,[]);
 writeFileSync(resolve(out,'browser.json'),JSON.stringify({url,checks,errors,desktop:{width:1440,height:1100},mobile:{width:390,height:844},screenshots:['overview.png','phase.png','leaf.png','compound.png']},null,2)+'\n');
 console.log('Browser verified',checks.length,'checks; no page errors; desktop and mobile; native package download.');
}finally{await browser.close()}
