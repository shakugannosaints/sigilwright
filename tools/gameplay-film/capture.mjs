import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { midgame } from './stage.mjs'

const [address, directory, part = 'all'] = process.argv.slice(2)
const skins = ['default','brass','blueprint','obsidian']
const parts = ['all','opening','later','atlas','stars','nest','title',...skins]
if (!address || !directory || !parts.includes(part)) throw new Error('Usage: node capture.mjs <production URL> <plate directory> ['+parts.join('|')+']')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const out = path.resolve(directory)
const fps = Number(process.env.FILM_FPS || 60)
const size = { width:1536, height:864 }
const density = 2
await mkdir(out, { recursive:true })
const browser = await chromium.launch({ channel:process.env.FILM_BROWSER || 'msedge', headless:true, args:['--mute-audio','--hide-scrollbars','--disable-background-timer-throttling'] })

async function desk(skin, save) {
  const ctx = await browser.newContext({ viewport:size, deviceScaleFactor:density, locale:'zh-CN', reducedMotion:'no-preference' })
  await ctx.addInitScript(({skin, save}) => {
    if (sessionStorage.getItem('film-desk')) return
    sessionStorage.setItem('film-desk', '1')
    localStorage.setItem('sigilwright.settings.v1', JSON.stringify({skin, guide:false, music:0, sfx:0, geometrySound:false, performanceWarnings:false}))
    if (save) {
      const state = JSON.parse(save)
      state.lastSeen = Date.now()
      localStorage.setItem('sigilwright.save.v1', JSON.stringify(state))
    }
  }, {skin, save})
  const page = await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', error => console.error('Game:', error))
  await page.goto(address)
  try { await page.locator('.ts-go:enabled').waitFor() }
  catch (error) { throw new Error('Game startup: '+(await page.locator('body').innerText()).slice(-1200), {cause:error}) }
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.evaluate(() => '__sw' in window || '__game' in window), false, 'Use the production build')
  return page
}

const elem = (p, selector) => p.locator(selector).first()
const box = async (p, selector) => {
  const b = await elem(p,selector).boundingBox()
  assert(b, 'Missing ' + selector)
  return [b.x,b.y,b.width,b.height]
}
const middle = ([x,y,w,h]) => [x+w/2,y+h/2]
const center = async (p, selector) => middle(await box(p,selector))
const world = (p,x,y) => elem(p,'[data-studio-layer="geometry"] > g').evaluate((g,v) => {
  const a = new DOMPoint(...v).matrixTransform(g.getScreenCTM()); return [a.x,a.y]
},[x,y])
const stageSelector = '[data-studio-layer="geometry"] > g'
const gen = '[data-guide="node-sigil"]'
const sink = '[data-guide="node-condenser"]'
const mana = '[data-res="mana"]'
const up = '.up-row[data-search-title="墨质精炼"]'
const nav = view => '[data-guide="nav-'+view+'"]:visible'
const rate = async p => parseFloat(await elem(p,mana+' .res-rate').innerText())
const balance = async p => parseFloat(await elem(p,mana+' .res-amt').innerText())
const dismiss = p => p.locator('.toast-x').evaluateAll(items => items.forEach(item => item.click()))
const isReady = () => {
  const s = document.querySelector('.studio-stage')
  return s?.dataset.geometryPending==='false' && s.dataset.economyPending==='false' && s.dataset.solveError==='false'
}
async function settle(p) {
  for(let i=0;i<80;i++) {
    if(await p.evaluate(isReady)) return
    await p.clock.runFor(100)
    await p.waitForTimeout(20)
  }
  throw new Error('The game did not finish solving the work')
}
async function enter(p) {
  await elem(p,'.ts-go').click()
  await elem(p,'.tb-tab').waitFor()
  await p.locator('.bp-workarea:visible, .studio-stage:visible').first().waitFor()
  await p.waitForFunction(() => {
    const r=document.querySelector('.tb-tab').getBoundingClientRect()
    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.tb-tab,.modal-back')
      && !document.querySelector('#entry-desk[data-phase]')
  })
  const modal=p.locator('.modal:visible')
  if(await modal.count()) {
    assert.match(await modal.innerText(),/离线/)
    await modal.locator('.modal-acts .primary').click()
  }
}

// Only the clock is driven. Every recorded pixel is Chromium's unmodified
// production viewport. Mouse coordinates are saved separately for the edit.
class Camera {
  constructor(page, cdp) { this.p=page; this.cdp=cdp; this.xy=[750,630]; this.pressed=false; this.ticks=0 }
  static async mount(p) {
    const now=Date.now()
    await p.clock.install({time:new Date(now)})
    await p.clock.pauseAt(new Date(now+800))
    return new Camera(p,await p.context().newCDPSession(p))
  }
  begin(name, anchors) {
    this.name=name; this.meta={fps,viewport:size,density,anchors,pointer:[],events:[],evidence:{}}
    const rec709='scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
    const args=['-nostdin','-y','-loglevel','error','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-an',
      '-vf',rec709,'-c:v','libx264','-threads','4','-preset','veryfast','-crf','13','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',path.join(out,name+'.mp4')]
    this.encoder=spawn(process.env.FFMPEG || 'ffmpeg',args,{stdio:['pipe','ignore','inherit'],windowsHide:true})
    this.done=once(this.encoder,'close')
    console.log('Capture',name)
  }
  async tick() {
    const dt=Math.round((this.ticks+1)*1000/fps)-Math.round(this.ticks*1000/fps)
    await this.p.clock.runFor(dt); this.ticks++
    if(this.name==='draw'||this.name==='symmetry') await dismiss(this.p)
    const {data}=await this.cdp.send('Page.captureScreenshot',{
      format:'jpeg',quality:94,captureBeyondViewport:false,fromSurface:true,optimizeForSpeed:true,
      clip:{x:0,y:0,...size,scale:density}
    })
    if(!this.encoder.stdin.write(Buffer.from(data,'base64'))) await once(this.encoder.stdin,'drain')
    this.meta.pointer.push([Math.round(this.xy[0]*10)/10,Math.round(this.xy[1]*10)/10,Number(this.pressed)])
  }
  async hold(t) { for(let i=0;i<Math.round(t*fps);i++) await this.tick() }
  async until(t) { while(this.meta.pointer.length<Math.round(t*fps)) await this.tick() }
  async point(xy) { this.xy=xy; await this.p.mouse.move(...xy) }
  async glide(to, duration) {
    const from=this.xy, n=Math.max(1,Math.round(duration*fps))
    for(let i=1;i<=n;i++) {
      const t=i/n, k=t*t*(3-2*t)
      await this.point(from.map((x,j)=>x+(to[j]-x)*k)); await this.tick()
    }
  }
  mark(action) { this.meta.events.push({action,frame:this.meta.pointer.length,pos:this.xy.map(Math.round)}) }
  async down() { await this.p.mouse.down(); this.pressed=true; this.mark('down') }
  async lift() { await this.p.mouse.up(); this.pressed=false; this.mark('up') }
  async tap(xy) { await this.point(xy); await this.down(); await this.hold(.10); await this.lift() }
  async finish(duration) {
    await this.until(duration)
    assert.equal(this.meta.pointer.length,Math.round(duration*fps))
    this.encoder.stdin.end()
    const [code]=await this.done; assert.equal(code,0,'Recording failed')
    await writeFile(path.join(out,this.name+'.json'),JSON.stringify(this.meta))
  }
}

async function opening(){
  const p=await desk('default')
  await enter(p)
  await elem(p,stageSelector).waitFor()
  await elem(p,'.st-name').fill('初火')
  await elem(p,'.st-name').press('Enter')
  await elem(p,'[data-tool="tri"]').click()
  await dismiss(p)
  const o=await world(p,0,0), tip=await world(p,0,.76), circle=await center(p,'[data-tool="circle"]')
  const a={origin:o,tip,circle,save:await box(p,'[data-guide="save"]'),analysis:await box(p,'.studio-stage'),name:await box(p,'.st-name')}
  const cam=await Camera.mount(p)
  await cam.point(o)
  cam.begin('draw',a)
  await cam.down();await cam.point([o[0],o[1]+.28*(tip[1]-o[1])])
  await cam.glide(tip,1.22);await cam.lift();await cam.hold(.42)
  await cam.glide(circle,.26);await cam.tap(circle);await cam.glide(o,.30)
  await cam.down();await cam.glide(tip,1.18);await cam.lift();await cam.hold(.30)
  await dismiss(p)
  await settle(p)
  await cam.glide(middle(a.save),.36);await cam.tap(middle(a.save));await cam.point([o[0]+240,o[1]+146])
  await cam.hold(.45)
  assert(await elem(p,'.st-dot.saved').count(),'First work saved')
  const readout=await p.locator('[data-panel="studio.right"]').innerText()
  cam.meta.evidence={work:await elem(p,'.st-name').inputValue(),readout}
  await cam.finish(5.5)

  await p.mouse.click(...await center(p,nav('blueprint')))
  await p.clock.runFor(650);await dismiss(p)
  const card='.lib-item[data-search-title="初火"]'
  const lib=await box(p,card), droplet=await box(p,sink)
  const origin=[lib[0]+34,lib[1]+Math.min(27,lib[3]/2)]
  const target=[droplet[0]-215,droplet[1]-17]
  cam.begin('place',{lib,droplet,target,graph:await box(p,'.bp-workarea')})
  await cam.point(origin);await cam.hold(.36);await cam.down()
  await cam.glide(target,1.28);await cam.lift();await cam.hold(.32)
  assert.equal(await p.locator(gen).count(),1,'Real library drag placed one source')
  await cam.glide([target[0]-18,target[1]+120],.25)
  await cam.until(2.8)
  await dismiss(p)
  cam.meta.anchors.generator=await box(p,gen)
  cam.meta.anchors.sink=await box(p,sink)
  await cam.finish(3)

  const output=await center(p,gen+' .bp-handle.source')
  const input=await center(p,sink+' .bp-handle.target')
  const wires={source:output,input,gen:await box(p,gen),sink:await box(p,sink),mana:await box(p,mana)}
  const before=await rate(p)
  cam.begin('wire',wires)
  await cam.point([output[0]-24,output[1]+25]);await cam.glide(output,.39);await cam.down()
  await cam.glide(input,1.36);await cam.hold(.12);await cam.lift()
  await cam.glide([input[0]+20,input[1]+90],.32)
  await cam.until(3);await dismiss(p)
  assert.equal(await p.locator('.react-flow__edge').count(),1)
  cam.meta.anchors.edges=await wirePaths(p)
  const first=await balance(p), flow=await rate(p)
  assert.equal(before,0);assert(flow>0)
  await cam.until(6.5)
  const last=await balance(p);assert(last>first)
  cam.meta.evidence={before,flow,first,last,edge:await elem(p,'.react-flow__edge').getAttribute('data-id')}
  await cam.finish(6.5)

  // Let the same active circuit pay for its first upgrade. This waiting interval
  // sits between cuts. The wallet is never set or awarded by the recorder.
  for(let i=0;i<12 && !(await elem(p,up+' button:last-child').isEnabled());i++) await p.clock.runFor(4000)
  const buy=await box(p,up+' button:last-child')
  assert(await elem(p,up+' button:last-child').isEnabled(),'Natural mana paid for ink quality')
  const row=await box(p,up)
  cam.begin('upgrade',{...wires,buy,row})
  const walletBefore=await balance(p), rateBefore=await rate(p)
  await cam.point([row[0]+24,row[1]+row[3]+24]);await cam.hold(.54)
  await cam.glide(middle(buy),.72);await cam.tap(middle(buy))
  await cam.glide([row[0]-35,row[1]+30],.28);await cam.until(2.65)
  const walletAfter=await balance(p), rateAfter=await rate(p)
  assert(rateAfter>rateBefore && walletAfter<walletBefore)
  cam.meta.evidence={walletBefore,walletAfter,rateBefore,rateAfter}
  await cam.finish(4.5)
  await p.context().close()
}

async function later() {
  const set=await midgame(root,path.join(out,'vite-cache'))
  const p=await desk('default',set.save)
  await enter(p)
  await elem(p,nav('blueprint')).click()
  const source='.react-flow__node[data-id="'+set.source+'"]'
  await elem(p,source+' .bp-node').dblclick()
  await elem(p,stageSelector).waitFor();await p.waitForFunction(isReady);await dismiss(p)
  assert.equal(await elem(p,'.st-name').inputValue(),'六重炎轮')
  const circle=elem(p,'[data-tool="circle"]')
  await circle.click()
  await elem(p,'[data-tool="symbrush"]').click()
  await p.getByRole('button',{name:'×6',exact:true}).click()
  const o=await world(p,0,0), base=await world(p,0,.48), rim=await world(p,0,.76)
  const tri=await center(p,'[data-guide="tool-tri"]')
  const sym={origin:o,tip:rim,base,tool:await box(p,'[data-tool="symbrush"]')}
  const cam=await Camera.mount(p)
  cam.begin('symmetry',sym)
  await cam.point([base[0]+38,base[1]+32]);await cam.glide(base,.57)
  await cam.down();await cam.glide(rim,1.12);await cam.lift();await cam.hold(.48)
  await dismiss(p);await cam.glide(tri,.25);await cam.tap(tri)
  const petal=await world(p,0,.48)
  await cam.glide(petal,.40);await cam.down()
  await cam.glide(await world(p,0,.76),1.05);await cam.lift();await cam.hold(.48)
  await dismiss(p);await settle(p)
  await cam.glide(await center(p,'[data-guide="save"]'),.32);await cam.tap(cam.xy)
  await cam.point([o[0]+252,o[1]+130])
  await cam.hold(.5)
  assert(await elem(p,'.st-dot.saved').count())
  cam.meta.evidence={symmetry:await elem(p,'[data-tool="symbrush"]').innerText(),readout:await elem(p,'[data-panel="studio.right"]').innerText()}
  await cam.finish(8)
  await p.mouse.click(...await center(p,nav('blueprint')))
  await p.clock.runFor(1200);await dismiss(p)
  for (const side of ['left','right']) {
    const toggle='[data-panel="blueprint.'+side+'"] .side-panel-toggle[aria-expanded="true"]'
    if(await p.locator(toggle).count()) {
      await p.mouse.click(...await center(p,toggle));await p.clock.runFor(450)
    }
  }
  await p.keyboard.press('f');await p.clock.runFor(1000)
  const nodeBox=id=>box(p,'.react-flow__node[data-id="'+id+'"]')
  const hull=await p.locator('.react-flow__node').evaluateAll(items=>items.map(el=>{
    const b=el.getBoundingClientRect();return [b.x,b.y,b.width,b.height]
  }))
  const edges=await wirePaths(p)
  assert.equal(hull.length,6);assert.equal(edges.length,5);assert(await rate(p)>0)
  cam.begin('network',{hull,edges,first:await nodeBox(set.source),thumb:await box(p,source+' .bpn-body > :first-child'),merge:await nodeBox(set.merge),amp:await nodeBox(set.amplify),sink:await nodeBox(set.sink)})
  cam.meta.evidence={nodes:hull.length,links:edges.length,rate:await rate(p)}
  await cam.point([20,848]);await cam.finish(5.5)
  await p.context().close()
}

function wirePaths(p) {
  return p.locator('.react-flow__edge .react-flow__edge-path').evaluateAll(items=>items.map(el=>{
    const length=el.getTotalLength(), mat=el.getScreenCTM()
    return Array.from({length:65},(_,i)=>{const v=el.getPointAtLength(i*length/64).matrixTransform(mat);return [v.x,v.y]})
  }))
}

// Read the actual saved design after the UI commits it. The last shoot reuses the
// very same serialized shapes, including game snapping, paints and solved references.
function savedDesign(page,id){
  return page.evaluate(async id=>{
    const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
    const db=await req(indexedDB.open('sigilwright.saves.v1'))
    try {
      const record=await req(db.transaction('records').objectStore('records').get([1,'design:'+id]))
      return await new Response(new Blob([record.data]).stream().pipeThrough(new DecompressionStream('deflate'))).json()
    } finally { db.close() }
  },id)
}

// Open the same game design through its real blueprint node in each skin.
async function rosette(skin) {
  const set=await midgame(root,path.join(out,'cache-'+skin),true)
  const p=await desk(skin,set.save)
  await enter(p);await elem(p,nav('blueprint')).click()
  await elem(p,'.react-flow__node[data-id="'+set.source+'"] .bp-node').dblclick()
  await elem(p,stageSelector).waitFor();await p.waitForFunction(isReady)
  await elem(p,'[data-tool="paint"]').click()
  await elem(p,'[data-paint-tool="fill"]').click()
  await elem(p,'.paint-symmetry select').selectOption('6')
  await p.locator('.paint-status').waitFor({state:'hidden'})
  const count=()=>p.locator('[data-studio-layer="geometry"] [data-area-overlay] [data-fill]').count()
  const start=await count()
  const a={origin:await world(p,0,0),rim:await world(p,0,1),targets:[],swatches:[]}
  for(const [i,color] of ['fire','water','wind'].entries()){
    a.targets.push(await world(p,set.fields[i].x,set.fields[i].y))
    a.swatches.push(await center(p,'[data-paint-color="'+color+'"]'))
  }
  const c=await Camera.mount(p)
  const click=async xy=>{await p.mouse.click(...xy);await p.clock.runFor(100)}
  await dismiss(p)
  if(skin==='default') {
    c.begin('paint',a);await c.point(a.targets[0]);await c.hold(.18)
  }
  for(let i=0;i<3;i++){
    if(skin==='default') {
      if(i){await c.glide(a.swatches[i],.20);await c.tap(a.swatches[i]);await c.glide(a.targets[i],.31)}
      await c.tap(a.targets[i]);await c.hold(.48)
    } else {
      await click(a.swatches[i]);await click(a.targets[i])
    }
    assert.equal(await count(),start+6*(i+1),'Six new colored faces for '+skin+' / '+i)
  }
  if(skin==='default'){
    c.meta.evidence={before:start,after:await count(),colors:['fire','water','wind']}
    await c.point([a.origin[0]+240,a.origin[1]+122]);await c.finish(4)
  }
  await click(await center(p,'[data-paint-draw]'))
  await click(await center(p,'[data-tool="tri"]'))
  await click(await center(p,'[data-tool="symbrush"]'))
  const six=await p.getByRole('button',{name:'×6',exact:true}).boundingBox()
  await click([six.x+six.width/2,six.y+six.height/2])
  await dismiss(p);await settle(p)
  const o=await world(p,0,0),rim=await world(p,0,1)
  const from=await world(p,0,.829), to=await world(p,0,.958)
  await c.point(from);c.begin('facet-'+skin,{origin:o,rim,from,to})
  await c.hold(.18);await c.down();await c.glide(to,.88);await c.lift();await c.hold(.20)
  await c.glide(await world(p,.64,.55),.28);await c.hold(.14)
  await dismiss(p);await settle(p)
  c.meta.evidence={faces:await count(),symmetry:await elem(p,'[data-tool="symbrush"]').innerText(),work:await elem(p,'.st-name').inputValue()}
  await c.finish(2.1)
  if(skin==='default'){
    await click(await center(p,'[data-guide="save"]'));await click(await center(p,'[data-tool="select"]'))
    await settle(p);await dismiss(p);await c.point([1500,840]);await p.clock.runFor(450)
    assert(await elem(p,'.st-dot.saved').count())
    c.begin('rosette',{origin:o,rim});c.meta.evidence={work:await elem(p,'.st-name').inputValue(),faces:await count(),saved:true}
    c.meta.document=(await savedDesign(p,set.crown)).doc
    assert.equal(c.meta.document.areaPaint.fills.length,55)
    assert.equal(c.meta.document.shapes.length,27)
    await c.finish(2.8)
  }
  await p.context().close()
}

async function atlas(){
  const set=await midgame(root,path.join(out,'cache-atlas'),true)
  const p=await desk('default',set.save)
  await enter(p);await elem(p,nav('ley')).click()
  const guide=elem(p,'.ley-tools-guide button')
  if(await guide.count()) await guide.click()
  const screen=(x,y)=>elem(p,'.ley-svg').evaluate((e,q)=>{
    const s=new DOMPoint(q[0],-q[1]).matrixTransform(e.getScreenCTM());return [s.x,s.y]
  },[x,y])
  const nodes=JSON.parse(set.save).ley.pos
  const pins=await Promise.all(Object.values(nodes).map(v=>screen(v.x,v.y)))
  const o=await screen(0,0),rim=await screen(0,1)
  const c=await Camera.mount(p)
  const move=async (from,to,duration)=>{
    await c.point(from);await c.down();await c.glide(to,duration);await c.lift();await c.hold(.13)
  }
  const home=await screen(0,0)
  const nodeCenter=await center(p,'.ley-node.aux .ley-node-ring')
  c.begin('ley',{origin:o,rim,pins,home,nodeCenter})
  await move(nodeCenter,home,.46)
  await p.mouse.click(...await center(p,'.ley-tools [aria-label="贯盘直线"]'));await p.clock.runFor(90)
  assert(await p.locator('.ley-svg.tool-line').count())
  const strokes=[[0,1],[1,2],[2,0]]
  for(const [i,j] of strokes){await move(pins[i],pins[j],.68);await dismiss(p)}
  const edges=await p.locator('.ley-line .vis').count()
  assert.equal(edges,3)
  await c.point([o[0]+215,o[1]+170]);await c.hold(.4)
  c.meta.evidence={edges,active:await p.locator('.ley-line.active').count(),mean:await elem(p,'.ley-panel .an-big').innerText()}
  await c.finish(4.8)
  await p.context().close()
}

async function stars(){
  const set=await midgame(root,path.join(out,'cache-stars'),true)
  const p=await desk('default',set.save)
  await enter(p);await elem(p,nav('stars')).click()
  await elem(p,'[data-star-constellation="I"]').click()
  await elem(p,'[data-guide="star-s.insight"] .st-hit').waitFor()
  await p.mouse.move(...await center(p,'[data-guide="star-s.insight"] .st-hit'))
  await p.keyboard.down('Control')
  for(const delta of [-500,-180]) { await p.mouse.wheel(0,delta);await p.waitForTimeout(120) }
  await p.keyboard.up('Control')
  await dismiss(p)
  const c=await Camera.mount(p)
  const ids=['s.insight','s.night','s.fine','s.condense']
  const star=id=>'[data-guide="star-'+id+'"]'
  const points=await Promise.all(ids.map(id=>center(p,star(id)+' .st-hit')))
  const lit=()=>p.locator('.st-svg .st-star.on').count()
  const before=await lit()
  c.begin('stars',{points,sky:await box(p,'.st-svg')})
  await c.point(points[0]);await c.hold(.12)
  for(let i=0;i<ids.length;i++){
    assert.equal(await elem(p,star(ids[i])).getAttribute('aria-disabled'),'false',ids[i])
    if(i)await c.glide(points[i],.34)
    await c.tap(points[i]);await c.hold(.20)
    assert(await p.locator(star(ids[i])+'.on').count(),ids[i])
  }
  await c.glide(points[1],.23);await c.tap(points[1])
  await c.point([points[1][0]+52,points[1][1]+70]);await dismiss(p)
  c.meta.evidence={before,after:await lit(),stars:ids};await c.finish(3.4)
  await p.context().close()
}

async function nest(){
  const child=JSON.parse(await readFile(path.join(out,'rosette.json'),'utf8')).document
  assert(child,'Capture the default studio plate before shooting nest')
  const set=await midgame(root,path.join(out,'cache-nest'),true,child)
  const p=await desk('default',set.save)
  await enter(p);await elem(p,nav('blueprint')).click()
  const card='.lib-item[data-search-title="七曜轮"]'
  const id=await elem(p,card).getAttribute('data-design-id')
  await elem(p,card).dblclick();await elem(p,stageSelector).waitFor();await p.waitForFunction(isReady)
  await elem(p,'[data-guide="tool-sub"]').click()
  await p.locator('.sub-pick-row').filter({hasText:'六瓣星轮'}).click()
  await elem(p,'[data-tool="symbrush"]').click()
  await p.getByRole('button',{name:'×6',exact:true}).click()
  await dismiss(p)
  const o=await world(p,0,0), rim=await world(p,0,1)
  const from=await world(p,0,.60),to=await world(p,0,.83)
  const c=await Camera.mount(p)
  await c.point(from)
  c.begin('nest',{origin:o,rim,from,to})
  await c.hold(.24);await c.down();await c.glide(to,1);await c.lift()
  // Changing one reference to seven replaces the vector layer with asynchronous
  // tiles. Expose the first post-release frame only after the new native surface exists.
  await p.clock.runFor(36);await settle(p)
  const readyTiles=p.locator('.studio-stage [data-nested-renderer][data-state="ready"]')
  for(let i=0;i<80 && !await readyTiles.count();i++){
    await p.clock.runFor(80);await p.waitForTimeout(40)
  }
  assert(await readyTiles.count(),'The composed seven-sigil surface is ready')
  await c.glide(await world(p,.74,.56),.26);await dismiss(p)
  await p.mouse.click(...await center(p,'[data-guide="save"]'));await p.clock.runFor(200)
  await p.mouse.click(...await center(p,'[data-tool="select"]'));await c.point([1500,838]);await p.clock.runFor(800);await dismiss(p)
  assert(await elem(p,'.st-dot.saved').count())
  const saved=await savedDesign(p,id)
  assert.deepEqual((await savedDesign(p,set.crown)).doc,child)
  const children=saved.doc.shapes.filter(s=>s.prim==='sub')
  assert.equal(children.length,7);assert(children.every(s=>s.p.did===Number(set.crown.slice(1))))
  c.meta.evidence={name:saved.name,child:'六瓣星轮',before:1,after:children.length}
  await c.finish(5.6);await p.context().close()
}

async function title(){
  const p=await desk('default')
  await p.waitForTimeout(1400)
  const cam=await Camera.mount(p)
  const title=await elem(p,'.entry-word h1:visible').evaluate(h=>{
    if(h.textContent!=='法阵工学') throw new Error('Expected the Chinese game title')
    const r=document.createRange();r.selectNodeContents(h)
    const b=r.getBoundingClientRect(), line=h.getBoundingClientRect()
    return [b.x,line.y,b.width,line.height]
  })
  cam.begin('title',{title})
  await cam.point([10,855]);await cam.finish(3);await p.context().close()
}

try {
  if(part==='opening'||part==='all') await opening()
  if(part==='later'||part==='all') await later()
  if(part==='title'||part==='all') await title()
  if(part==='atlas'||part==='all') await atlas()
  if(part==='stars'||part==='all') await stars()
  for(const skin of skins) if(part===skin||part==='all') await rosette(skin)
  if(part==='nest'||part==='all') await nest()
} finally { await browser.close() }
