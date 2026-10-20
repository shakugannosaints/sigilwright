/** Reproducible player gestures in the real Studio; no drawing is injected. */
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pilot} from './amplifier-editor-gestures.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const out=resolve('docs/reviews/2026-10-20/amplifier-geometry/editor/verified')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.EDGE_PATH??'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:!process.argv.includes('--headed')})
const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[],checks=[]
page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message))
const check=(name,value)=>{assert.ok(value,name);checks.push(name)}
const pause=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
const full=r=>r.units.every(u=>u.quality===1)
const outputs=r=>r.values.map(v=>v.output)
const close=(a,b)=>Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b))
const p=pilot(page,out),clear=async()=>{await page.getByRole('button',{name:'清空本轮画布',exact:true}).click();p.actions.push({type:'clear'})}
const choose=async variant=>{await p.tool('星形');await page.getByRole('button',{name:`{${variant}}`,exact:true}).click();p.actions.push({type:'variant',value:variant})}
const rotate8=async()=>{await p.press('k');await page.getByRole('dialog').getByRole('button',{name:/旋转复制 ×8$/}).click();p.actions.push({type:'construct',name:'旋转复制 ×8'})}
const middle=l=>[(l.a.x+l.b.x)/2,(l.a.y+l.b.y)/2]
try {
  await page.goto(`${process.env.LAB_URL??'http://127.0.0.1:5186'}/tests/fixtures/amplifier-editor.html`)
  await page.getByText('先画一个圆，再连线或添加相切圆。没有阵律时仍可获得基础增幅。').waitFor()
  check('空白画布显示可执行的起步提示',true)
  await p.tool('圆');await p.drag([0,0],[0,.82]);await choose('5/2');await p.drag([0,0],[0,.82]);const initial=await p.settle()
  check('鼠标手绘五芒星由实际圆线识别，未注入描述',initial.units.length===1&&initial.units[0].n===5&&full(initial))
  await p.press('Control+a');await p.tool('旋转选区')
  for(let i=0;i<24;i++){await page.getByRole('button',{name:'选区逆时针旋转 15°',exact:true}).click();p.actions.push({type:'rotateButton',degrees:15})}
  const rotation=await p.save('01-rotation','真实工具按钮连续旋转 24 × 15°。')
  check('旋转一整周后仍满分，六个输入收益不变',full(rotation)&&outputs(rotation).every((v,i)=>close(v,outputs(initial)[i])))
  await p.press('Escape');await p.press('Escape')
  let r=rotation
  for(let depth=0;depth<2;depth++){
    const target=p.crossings({doc:{lines:r.doc.lines.slice(depth*5,depth*5+5)}}).sort((a,b)=>b.y-a.y)[0]
    await p.tool('圆');await p.drag([0,0],[target.x+.0002,target.y-.0001]);await choose('5/2');await p.drag([0,0],[target.x-.0001,target.y+.0002]);r=await p.settle()
  }
  const chain=await p.save('02-chain','三层五芒星逐次沿上一层实际交点吸附。')
  check('三层交点递阶的图形与两条关系均满分',chain.units.length===3&&full(chain)&&chain.edges.length===2&&chain.edges.every(e=>e.quality===1)&&chain.values[3].H>1)
  await p.press('v');const shape=(await p.read()).doc.shapes.at(-1),a=shape.p.rot,b=a+4*Math.PI/5,R=shape.p.R
  await p.click(R*(Math.cos(a)+Math.cos(b))/2,R*(Math.sin(a)+Math.sin(b))/2)
  check('用画布选中最内层星形',(await p.read()).selection[0]===shape.id)
  const angle=page.getByRole('textbox',{name:'∠ °',exact:true}),original=Number(await angle.inputValue()),micro=[]
  for(const offset of [-.000572957795,0,.000572957795,.05,.61]) {
    await angle.fill(String(original+offset));await angle.press('Enter');p.actions.push({type:'property',name:'∠ °',value:String(original+offset)});const q=await p.settle();micro.push({offset,units:q.units,edges:q.edges,value:q.values[3]})
  }
  await writeFile(join(out,'micro-phase.json'),JSON.stringify(micro,null,2)+'\n')
  check('微相位偏差不破坏本层完整性',micro.every(q=>q.units.length===3&&q.units.every(u=>u.quality===1)))
  check('正负 1e-5 弧度的总输出变化均小于 0.001%',micro.slice(0,3).every(q=>Math.abs(q.value.output-chain.values[3].output)/chain.values[3].output<1e-5))
  check('真正错位会失去递阶，不伪装成满分',micro.at(-1).value.H===0&&micro.at(-1).value.output<chain.values[3].output*.6)
  await p.save('03-misaligned','最内层单独旋转 0.61°，封形仍完整，层间对应不成立。')
  check('面板区分封形完整与递阶条件缺失',(await page.locator('.amp-feedback').innerText()).includes('封形完整')&&(await page.locator('[data-testid=amp-chain]').innerText()).includes('对应'))
  await clear()
  const central=.35,s=Math.sin(Math.PI/8),orbit=central/(1-s),reach=orbit*(1+s)
  await p.tool('圆');await p.drag([0,0],[0,central]);await p.drag([0,orbit],[0,central+.0001]);await p.press('v');await p.click(0,reach);await rotate8()
  const guard=await p.settle();check('手绘相切圆加旋转复制得到完整八圆拱卫',guard.units.length===1&&guard.units[0].type==='rose'&&full(guard))
  await p.press('Escape');await choose('8/3');await p.drag([0,0],[0,central]);r=await p.settle()
  for(let depth=0;depth<2;depth++){
    const target=middle(r.doc.lines[depth*8]);await p.tool('圆');await p.drag([0,0],target);await choose('8/3');await p.drag([0,0],target);r=await p.settle()
  }
  const hybrid=await p.save('04-hybrid','拱卫内沿整圈中点轨道连续绘制三层 8/3 星封。')
  check('实际复杂组合同时成立递阶与拱卫',hybrid.units.length===4&&full(hybrid)&&hybrid.values[3].type==='递阶＋拱卫'&&hybrid.edges.every(e=>e.quality===1))
  check('面板正确区分中点轨道和交点轨道',hybrid.edges.filter(e=>e.kind==='nested-orbit').every(e=>e.orbitKind==='midpoint'))
  await page.locator('.amp-edge').first().focus();await pause();check('键盘聚焦关系可定位实际参与笔画',await page.locator('.shape-hi').count()>=2)
  await page.screenshot({path:join(out,'05-keyboard-highlight.png')});await page.locator('.amp-edge').first().blur()
  await page.setViewportSize({width:390,height:844});await pause();check('390 宽度没有横向溢出',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.screenshot({path:join(out,'06-narrow.png'),fullPage:true});await page.getByRole('button',{name:'清空本轮画布',exact:true}).scrollIntoViewIfNeeded()
  check('窄屏可以滚到反馈底部，内容未被裁掉',await page.getByRole('button',{name:'清空本轮画布',exact:true}).evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight}))
  await page.screenshot({path:join(out,'06-narrow-feedback.png')});await page.setViewportSize({width:1500,height:1000});await page.locator('.amp-lab-header').scrollIntoViewIfNeeded();await pause()
  await clear();await p.tool('圆');await p.drag([0,0],[0,.82]);const density=[]
  for(const step of [11,10,9]){
    for(const offset of [0,15,30]){
      const a=(90+offset)*Math.PI/180,b=a+step*Math.PI/12,A=[.82*Math.cos(a),.82*Math.sin(a)],B=[.82*Math.cos(b),.82*Math.sin(b)]
      await p.tool('线段');await p.drag(A,B);await p.press('v');await p.click(.8*A[0]+.2*B[0],.8*A[1]+.2*B[1]);await rotate8()
    }
    r=await p.settle();density.push({step,report:r});check(`24/${step} 线族完整识别`,r.units.some(u=>u.n===24&&u.k===step&&u.quality===1))
  }
  await p.save('07-density','九次手绘弦线与旋转复制组成三个同顶 24 点星封，共 72 条线。')
  await writeFile(join(out,'density-series.json'),JSON.stringify(density,null,2)+'\n')
  check('72 条线只计三个完整星封，不重复奖励五个子循环',r.counts.lines===72&&r.units.length===3&&r.subsetAlternatives===5)
  check('第三个无支撑密集线族使六个输入的输出均下降',outputs(density[2].report).every((v,i)=>v<outputs(density[1].report)[i]))
  check('密集构筑有实际超载和支撑不足提示',r.cost.eta<1&&(await page.locator('.amp-feedback').innerText()).includes('支撑不足'))
  await page.route('**/__amplifier-study',route=>route.fulfill({status:408,contentType:'application/json',body:JSON.stringify({error:'识别超过 5 秒，已停止。请撤销最近一步或减少笔画后重试；画稿仍在。'})}))
  await p.press('Control+z');await page.getByRole('alert').waitFor();const afterFailure=await p.read()
  check('识别失败显示可操作错误，移除过期收益',await page.locator('[data-testid=amp-summary]').count()===0&&(await page.getByRole('alert').innerText()).includes('重新识别'))
  await page.screenshot({path:join(out,'08-analysis-failure.png')})
  await page.unroute('**/__amplifier-study');await page.getByRole('button',{name:'重新识别',exact:true}).click();await p.settle()
  check('失败期间画稿保留，重试可以恢复',JSON.stringify((await p.read()).doc)===JSON.stringify(afterFailure.doc))
  await p.save('09-recovered','注入 HTTP 408 后保留画稿，撤掉故障并通过界面重试。不是实测的服务端超时。')
  await clear();await p.tool('圆');await p.drag([0,0],[0,.35]);await p.tool('线段');const v=.35/Math.SQRT2;await p.drag([0,.35],[-v,-v]);await p.press('v');await p.click(-v*.7,.35*.3-v*.7);await rotate8()
  const whole=await p.settle(),copy=(await p.read()).doc.shapes.at(-1)
  await p.press('Escape');await p.click(.8*copy.p.x1+.2*copy.p.x2,.8*copy.p.y1+.2*copy.p.y2);await p.press('d');await p.press('Delete')
  const missing=await p.save('10-missing-line','通过现有解联工具独立一只旋转副本，再删除一条线，缺失提示不按完整封奖励。')
  check('删去一笔后报告 7/8，未误认完整星封',missing.units.length===0&&missing.near.some(n=>n.n===8&&n.k===3&&n.matched===7))
  await p.press('Control+z');const undo=await p.settle();check('撤销后完整识别与收益恢复',undo.units.length===1&&full(undo)&&outputs(undo).every((v,i)=>close(v,outputs(whole)[i])))
  check('全过程没有浏览器运行时异常',errors.length===0)
  await writeFile(join(out,'browser-checks.json'),JSON.stringify({status:'passed',browser:await browser.version(),mode:'scripted pointer and keyboard gestures in real Studio',checks,errors,cases:p.cases.map(c=>c.id),actions:p.actions},null,2)+'\n')
  console.log(JSON.stringify({status:'passed',checks:checks.length,errors,cases:p.cases.length,out}))
}finally {await context.close();await browser.close()}
