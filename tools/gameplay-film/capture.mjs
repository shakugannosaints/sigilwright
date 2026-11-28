import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { designNames, filmLocale, midgame, paletteFor } from './stage.mjs'

const [address, directory, part = 'all'] = process.argv.slice(2)
const skins = ['default','brass','blueprint','obsidian']
const parts = ['all','drawing','color','circuit','atlas','stars','nest','title',...skins]
if (!address || !directory || !parts.includes(part)) throw new Error('Usage: node capture.mjs <production URL> <plate directory> ['+parts.join('|')+']')
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const strings=JSON.parse(await readFile(path.join(root,'src/i18n',filmLocale+'.json'),'utf8'))
const out = path.resolve(directory)
const fps = Number(process.env.FILM_FPS || 60)
const size = { width:1536, height:864 }
const density = 2
await mkdir(out, { recursive:true })
const browser = await chromium.launch({ channel:process.env.FILM_BROWSER || 'msedge', headless:true, args:['--mute-audio','--hide-scrollbars','--disable-background-timer-throttling'] })

async function desk(skin, save) {
  const ctx = await browser.newContext({ viewport:size, deviceScaleFactor:density, locale:filmLocale, reducedMotion:'no-preference' })
  await ctx.addInitScript(({skin, save, locale}) => {
    if (sessionStorage.getItem('film-desk')) return
    sessionStorage.setItem('film-desk', '1')
    localStorage.setItem('sigilwright.settings.v1', JSON.stringify({skin, locale, guide:false, music:0, sfx:0, geometrySound:false, performanceWarnings:false}))
    if (save) {
      const state = JSON.parse(save)
      state.lastSeen = Date.now()
      localStorage.setItem('sigilwright.save.v1', JSON.stringify(state))
    }
  }, {skin, save, locale:filmLocale})
  const page = await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', error => console.error('Game:', error))
  await page.goto(address)
  try { await page.locator('.ts-go:enabled').waitFor() }
  catch (error) { throw new Error('Game startup: '+(await page.locator('body').innerText()).slice(-1200), {cause:error}) }
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.locator('html').getAttribute('lang'),filmLocale)
  assert.equal(await page.locator('.entry-word h1:visible').innerText(),strings['game.title'])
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
const nav = view => '[data-guide="nav-'+view+'"]:visible'
const rate = async p => parseFloat(await elem(p,mana+' .res-rate').innerText())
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
    assert((await modal.innerText()).includes(strings['offline.title']))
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
  begin(name, anchors, acceptFrame) {
    this.acceptFrame=acceptFrame
    this.name=name; this.meta={fps,locale:filmLocale,viewport:size,density,anchors,pointer:[],events:[],cues:{},evidence:{}}
    const rec709='scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
    const args=['-nostdin','-y','-loglevel','error','-threads','2','-filter_threads','1','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-an',
      '-vf',rec709,'-c:v','libx264','-threads','2','-preset','veryfast','-x264-params','rc-lookahead=5','-crf','13','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',path.join(out,name+'.mp4')]
    this.encoder=spawn(process.env.FFMPEG || 'ffmpeg',args,{stdio:['pipe','ignore','inherit'],windowsHide:true})
    this.done=once(this.encoder,'close')
    console.log('Capture',name)
  }
  async tick() {
    const dt=Math.round((this.ticks+1)*1000/fps)-Math.round(this.ticks*1000/fps)
    await this.p.clock.runFor(dt); this.ticks++
    await dismiss(this.p)
    for(let attempt=0; ; attempt++){
      const {data}=await this.cdp.send('Page.captureScreenshot',{
        format:'jpeg',quality:94,captureBeyondViewport:false,fromSurface:true,optimizeForSpeed:true,
        clip:{x:0,y:0,...size,scale:density}
      })
      if(!this.acceptFrame || await this.acceptFrame(data)){
        if(!this.encoder.stdin.write(Buffer.from(data,'base64'))) await once(this.encoder.stdin,'drain')
        break
      }
      assert(attempt<80, this.name+' did not settle for frame '+this.meta.pointer.length)
      await this.p.clock.runFor(16)
      await this.p.waitForTimeout(12)
    }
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
  cue(name) { this.meta.cues[name]=this.meta.pointer.length }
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


// Inspect the captured pixels. The compositor can still show a pending port
// after the worker has delivered a ready layout to the DOM.
async function circuitExposure({jpeg,source,input,density,connected}) {
  const left=Math.floor(source[0])-10, top=Math.floor(Math.min(source[1],input[1]))-12
  const width=Math.ceil(input[0])-left+10, height=Math.ceil(Math.max(source[1],input[1]))-top+12
  const bytes=Uint8Array.from(atob(jpeg),ch=>ch.charCodeAt(0))
  const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}),
    left*density,top*density,width*density,height*density)
  const ctx=new OffscreenCanvas(width,height).getContext('2d')
  ctx.drawImage(image,0,0,width,height)
  image.close()
  const rgba=ctx.getImageData(0,0,width,height).data
  const offset=(x,y)=>4*((y-top)*width+x-left)
  const [sx,sy]=source.map(Math.round)
  let cyan=0
  for(let y=sy-7;y<=sy+7;y++)for(let x=sx-7;x<=sx+7;x++){
    const i=offset(x,y), r=rgba[i], g=rgba[i+1], b=rgba[i+2]
    if(g>115 && b>100 && g-r>35 && b-r>35)cyan++
  }
  if(cyan<8)return null
  if(!connected)return []

  const edge=document.querySelector('.react-flow__edge .react-flow__edge-path')
  const length=edge?.getTotalLength()
  if(!length)return null
  const mat=edge.getScreenCTM()
  const path=Array.from({length:65},(_,i)=>{
    const point=edge.getPointAtLength(i*length/64).matrixTransform(mat)
    return [point.x,point.y]
  })
  const attached=([x,y],anchor)=>Math.abs(x-anchor[0])<12 && Math.abs(y-anchor[1])<4
  if(!attached(path[0],source) || !attached(path[64],input))return null
  for(const i of [8,20,32,44,56]){
    const [x,y]=path[i].map(Math.round)
    const grid=(rgba[offset(x,y-7)]+rgba[offset(x,y+7)])/2
    let copper=0
    for(let dy=-3;dy<=3;dy++)copper=Math.max(copper,rgba[offset(x,y+dy)])
    if(copper-grid<24)return null
  }
  return [path]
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


async function workbench(set,skin='default'){
  const p=await desk(skin,set.save)
  await enter(p);await elem(p,nav('blueprint')).click()
  await elem(p,'.react-flow__node[data-id="'+set.source+'"] .bp-node').dblclick()
  await elem(p,stageSelector).waitFor();await p.waitForFunction(isReady);await dismiss(p)
  return p
}
const registration=async p=>({origin:await world(p,0,0),rim:await world(p,0,1)})
const clickControl=async(p,selector)=>{
  await p.mouse.click(...await center(p,selector));await p.clock.runFor(48)
}
async function saveWork(p,id){
  await settle(p);await clickControl(p,'[data-guide="save"]');await p.clock.runFor(480)
  assert(await elem(p,'.st-dot.saved').count(),'The game saved the work')
  await dismiss(p)
  return (await savedDesign(p,id)).doc
}
async function drag(c,from,to,duration){
  await c.point(from);await c.down();await c.glide(to,duration);await c.lift()
}
async function symmetrySix(p){
  await clickControl(p,'[data-tool="symbrush"]')
  const b=await p.getByRole('button',{name:'×6',exact:true}).boundingBox()
  assert(b);await p.mouse.click(b.x+b.width/2,b.y+b.height/2);await p.clock.runFor(50)
}
async function drawing(){
  const set=await midgame(root,path.join(out,'cache-drawing'),true,undefined,'drawing')
  const p=await workbench(set), c=await Camera.mount(p)
  const pick=tool=>clickControl(p,'[data-tool="'+tool+'"]')
  await pick('select')
  await p.keyboard.press('Control+a');await p.keyboard.press('Delete');await p.clock.runFor(100)
  await pick('tri')
  const a=await registration(p),o=a.origin,point=(x,y)=>world(p,x,y)

  c.begin('nib',{...a})
  await c.point(o);await c.down();await c.point(await point(0,.16))
  await c.glide(await point(0,.56),1.04);await c.lift();c.cue('triangle')
  await c.glide(await point(.08,-.28),.27);await c.hold(.24)
  await pick('select');await c.tap(await point(.08,-.28));await c.hold(.18)
  await dismiss(p)
  assert(await elem(p,'[data-guide="act-circumcircle"]').count(),'The triangle is selected')
  await c.finish(2.1)

  const outer=await center(p,'[data-guide="act-circumcircle"]'),inner=await center(p,'[data-guide="act-incircle"]')
  c.begin('compass',{...a,outer,inner})
  await c.glide(outer,.33);await c.hold(.16);await c.tap(outer);c.cue('outer')
  await c.glide(inner,.26);await c.hold(.12);await c.tap(inner);c.cue('inner')
  await c.glide(await point(.35,-.21),.22);await dismiss(p);await c.until(1.52)
  await p.keyboard.press('m');await p.clock.runFor(90)
  const mirror='.construction-menu .cmd-sug-row:has-text('+JSON.stringify(strings['keys.s.mirrorHorizontal'])+')'
  c.meta.anchors.mirror=await box(p,mirror)
  await c.glide(middle(c.meta.anchors.mirror),.22);await c.tap(c.xy);c.cue('mirror')
  await c.point(await point(0,.56));await dismiss(p);await c.finish(2.48)

  const handle=await center(p,'.studio-stage rect.handle')
  c.begin('linkage',{...a,handle})
  await c.point(handle);await c.hold(.08);await c.down()
  await c.glide(await point(-.18,.675),.53);await c.glide(await point(0,.83),.73)
  await c.lift();c.cue('stretched');await c.hold(.16)
  await c.point(await point(.55,.32));await dismiss(p)
  const linked=await saveWork(p,set.crown)
  assert.equal(linked.shapes.length,4)
  const primary=linked.shapes.find(s=>!s.bind)
  assert(primary.prim==='tri' && primary.p.R>.77)
  c.meta.evidence={beforeRadius:Math.hypot(handle[0]-o[0],handle[1]-o[1])/Math.abs(a.rim[1]-o[1]),afterRadius:primary.p.R,bindings:linked.shapes.filter(s=>s.bind).map(s=>s.bind)}
  await c.finish(1.98)

  await pick('hex')
  c.begin('frame',{...a})
  await c.point(o);await c.down();await c.glide(await point(0,.94),.84);await c.lift();c.cue('hex')
  await c.hold(.18);await pick('circle')
  await drag(c,o,await point(.94,0),.54);c.cue('bezel');await c.hold(.12)
  await drag(c,o,await point(0,.135),.38);c.cue('hub');await c.hold(.10)
  await drag(c,o,await point(0,.30),.40);c.cue('collar')
  await dismiss(p);await c.finish(3.0)

  // The small off-axis bezels need free placement. Snapping the end back
  // to the start would commit the game's click-size circle instead.
  if(await p.locator('[data-tool="snap"].on').count()) await pick('snap')
  const control=await box(p,'[data-tool="symbrush"]')
  const base=await point(0,.49),tip=await point(0,.772)
  c.begin('petalwork',{...a,control,base,tip})
  await c.point(middle(control));await c.tap(c.xy);await p.clock.runFor(60)
  const six=await p.getByRole('button',{name:'×6',exact:true}).boundingBox()
  assert(six);const choice=[six.x+six.width/2,six.y+six.height/2]
  c.meta.anchors.choice=choice;await c.glide(choice,.21);await c.tap(choice);c.cue('six')
  await c.glide(base,.38);await c.down();await c.glide(tip,.96);await c.lift();c.cue('petals')
  await c.hold(.30);const eye=await point(0,.842),end=await point(.052,.842)
  c.meta.anchors.eye=eye;await c.glide(eye,.26);await drag(c,eye,end,.52);c.cue('eyes')
  await c.point(await point(.64,.42));await dismiss(p);await c.hold(.16)
  c.meta.document=await saveWork(p,set.crown)
  assert.equal(c.meta.document.shapes.length,20,'All geometry is player-built')
  assert(c.meta.document.shapes.slice(-6).every(s=>s.prim==='circle' && s.p.r>.04 && s.p.r<.072),'Six inset bezels')
  c.meta.evidence={work:await elem(p,'.st-name').inputValue(),shapes:c.meta.document.shapes.length}
  await c.finish(3.7);await p.context().close()
}

async function colorDrawing(){
  const raw=JSON.parse(await readFile(path.join(out,'petalwork.json'),'utf8')).document
  const set=await midgame(root,path.join(out,'cache-color'),true,raw,'color')
  const targets=await paletteFor(root,path.join(out,'cache-palette'),raw)
  const p=await workbench(set)
  await elem(p,'[data-tool="paint"]').click()
  await elem(p,'[data-paint-tool="fill"]').click()
  await elem(p,'.paint-symmetry select').selectOption('6')
  await p.locator('.paint-status').waitFor({state:'hidden'})
  const c=await Camera.mount(p),a=await registration(p)
  const count=()=>p.locator('[data-studio-layer="geometry"] [data-area-overlay] [data-fill]').count()
  assert.equal(await count(),0)
  a.targets=await Promise.all([...targets,{x:0,y:0}].map(pt=>world(p,pt.x,pt.y)))
  a.colors=['fire','water','earth','wind','water','fire','earth','wind'].slice(0,targets.length).concat('earth')
  c.begin('lacquer',a)
  for(let i=0;i<a.targets.length;i++){
    const swatch=await center(p,'[data-paint-color="'+a.colors[i]+'"]')
    await c.point(swatch);await c.tap(swatch);await c.glide(a.targets[i],.24)
    c.cue('face'+i);await c.tap(a.targets[i]);await c.hold(.19)
    assert.equal(await count(),i===targets.length?6*targets.length+1:6*(i+1),'Six painted faces at stroke '+i)
  }
  await c.point(await world(p,.71,.43));await c.hold(.22)
  c.meta.evidence={start:0,faces:await count(),strokes:a.targets.length}
  await c.finish(7.2)

  await clickControl(p,'[data-paint-tool="stroke"]')
  await clickControl(p,'[data-paint-range="whole"]')
  const ring=await world(p,.94,0), spine=await world(p,0,-raw.shapes.find(s=>s.prim==='tri').p.R/2)
  c.begin('enamel',{...await registration(p),ring,spine})
  await clickControl(p,'[data-paint-color="water"]')
  await c.point(await world(p,.80,.17));await c.glide(ring,.35);await c.tap(ring);c.cue('ring')
  await c.hold(.27);await clickControl(p,'[data-paint-color="fire"]')
  await c.glide(spine,.47);await c.tap(spine);c.cue('spine')
  await c.glide(await world(p,.71,-.46),.25);await c.hold(.23)
  await clickControl(p,'[data-paint-draw]')
  const full=await saveWork(p,set.crown)
  assert.equal(full.areaPaint.fills.length,6*targets.length+1)
  assert(full.shapes.some(s=>s.paint?.length),'A stroke has real enamel')
  c.meta.document=full
  c.meta.evidence={paintedShapes:full.shapes.filter(s=>s.paint?.length).length,faces:full.areaPaint.fills.length}
  await c.finish(2.3);await p.context().close()
}

async function rosette(skin){
  const doc=JSON.parse(await readFile(path.join(out,'enamel.json'),'utf8')).document
  const set=await midgame(root,path.join(out,'cache-'+skin),true,doc,'facet')
  const p=await workbench(set,skin),c=await Camera.mount(p)
  await clickControl(p,'[data-tool="tri"]');await symmetrySix(p);await dismiss(p)
  if(await p.locator('[data-tool="snap"].on').count()) await clickControl(p,'[data-tool="snap"]')
  const a=await registration(p),from=await world(p,0,.829),to=await world(p,0,.958)
  await c.point(from);c.begin('facet-'+skin,{...a,from,to})
  await c.hold(.18);await drag(c,from,to,.88);c.cue('sixPoints');await c.hold(.20)
  await c.glide(await world(p,.64,.55),.28);await c.hold(.14);await dismiss(p);await settle(p)
  c.meta.evidence={work:await elem(p,'.st-name').inputValue(),faces:doc.areaPaint.fills.length,symmetry:await elem(p,'[data-tool="symbrush"]').innerText()}
  await c.finish(2.1)
  if(skin==='default'){
    const final=await saveWork(p,set.crown)
    assert.equal(final.shapes.length,doc.shapes.length+6)
    assert(final.shapes.slice(-6).every(s=>s.prim==='tri' && s.p.R>.10 && s.p.R<.16))
    await clickControl(p,'[data-tool="select"]');await c.point([1516,839]);await p.clock.runFor(450);await dismiss(p)
    c.begin('rosette',a);c.meta.document=final
    c.meta.evidence={work:await elem(p,'.st-name').inputValue(),faces:final.areaPaint.fills.length,saved:true}
    await c.finish(2.8)
  }
  await p.context().close()
}

async function circuit(){
  const child=JSON.parse(await readFile(path.join(out,'rosette.json'),'utf8')).document
  const set=await midgame(root,path.join(out,'cache-circuit'),true,child,'circuit')
  const p=await desk('default',set.save);await enter(p);await elem(p,nav('blueprint')).click()
  const c=await Camera.mount(p)
  for(const side of ['left','right']){
    const panel='[data-panel="blueprint.'+side+'"] .side-panel-toggle[aria-expanded="true"]'
    if(await p.locator(panel).count())await clickControl(p,panel)
  }
  await p.keyboard.press('f');await p.clock.runFor(900);await dismiss(p)
  const source=await center(p,gen+' .bpn-ports .bp-handle.source'),input=await center(p,sink+' .bp-handle.target')
  const a={source,input,thumb:await box(p,gen+' .bpn-body > :first-child'),gen:await box(p,gen),sink:await box(p,sink)}
  const acceptFrame=async jpeg=>{
    const edges=await p.evaluate(circuitExposure,{jpeg,source,input,density,connected:c.meta.cues.connect!==undefined})
    if(!edges)return false
    if(edges.length)a.edges=edges
    return true
  }
  c.begin('circuit',a,acceptFrame);await c.point(middle(a.thumb));await c.hold(.11);await c.glide(source,.47)
  const before=await rate(p)
  await drag(c,source,input,.77);c.cue('connect')
  await c.glide([input[0]+6,input[1]+68],.24)
  await c.hold(.25)
  const after=await rate(p)
  assert.equal(a.edges.length,1);assert(before===0&&after>0)
  assert.deepEqual((await savedDesign(p,set.crown)).doc,child)
  c.meta.evidence={work:await elem(p,gen+' .bpn-title').innerText(),before,after,edges:a.edges.length}
  await c.finish(2.55);await p.context().close()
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
  await p.mouse.click(...await center(p,'.ley-tools [aria-label='+JSON.stringify(strings['ley.tool.line'])+']'));await p.clock.runFor(90)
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
  const card='.lib-item[data-search-title='+JSON.stringify(designNames.host)+']'
  const id=await elem(p,card).getAttribute('data-design-id')
  await elem(p,card).dblclick();await elem(p,stageSelector).waitFor();await p.waitForFunction(isReady)
  await elem(p,'[data-guide="tool-sub"]').click()
  await p.locator('.sub-pick-row').filter({hasText:designNames.rosette}).click()
  await elem(p,'[data-tool="symbrush"]').click()
  await p.getByRole('button',{name:'×6',exact:true}).click()
  await dismiss(p)
  const o=await world(p,0,0), rim=await world(p,0,1)
  const from=await world(p,0,.60),to=await world(p,0,.83)
  const c=await Camera.mount(p)
  await c.point(from)
  c.begin('nest',{origin:o,rim,from,to})
  await c.hold(.24);await c.down();await c.glide(to,1);await c.lift()
  // Lighter children stay in exact SVG; larger ones switch to asynchronous tiles.
  // Expose the first post-drop frame once the game has presented all seven references.
  await p.clock.runFor(36);await settle(p)
  const surface=p.locator('.studio-stage [data-studio-layer="geometry"] [data-nested-renderer]')
  const renderer=()=>surface.evaluateAll(layers=>layers.find(g=>
    g.dataset.state==='ready' || (g.dataset.nestedRenderer==='vector' && g.querySelectorAll(':scope > use').length===7)
  )?.dataset.nestedRenderer)
  for(let i=0;i<80 && !await renderer();i++){
    await p.clock.runFor(80);await p.waitForTimeout(40)
  }
  const backend=await renderer()
  assert(backend,'The composed seven-sigil surface is ready')
  await c.glide(await world(p,.74,.56),.26);await dismiss(p)
  await p.mouse.click(...await center(p,'[data-guide="save"]'));await p.clock.runFor(200)
  await p.mouse.click(...await center(p,'[data-tool="select"]'));await c.point([1500,838]);await p.clock.runFor(800);await dismiss(p)
  assert(await elem(p,'.st-dot.saved').count())
  const saved=await savedDesign(p,id)
  const savedChild=await savedDesign(p,set.crown)
  assert.deepEqual(savedChild.doc,child)
  const children=saved.doc.shapes.filter(s=>s.prim==='sub')
  assert.equal(children.length,7);assert(children.every(s=>s.p.did===Number(set.crown.slice(1))))
  c.meta.evidence={name:saved.name,child:savedChild.name,before:1,after:children.length,renderer:backend}
  await c.finish(5.6);await p.context().close()
}

async function title(){
  const p=await desk('default')
  await p.waitForTimeout(1400)
  const cam=await Camera.mount(p)
  const heading=elem(p,'.entry-word h1:visible')
  const title=await heading.evaluate(h=>{
    const r=document.createRange();r.selectNodeContents(h)
    const b=r.getBoundingClientRect(), line=h.getBoundingClientRect()
    // The final letter can paint past a negatively tracked DOM text range.
    const pad=Math.ceil(parseFloat(getComputedStyle(h).fontSize)*0.12)
    return [b.x-pad,line.y,b.width+2*pad,line.height]
  })
  cam.begin('title',{title})
  cam.meta.evidence.wordmark=await heading.innerText()
  await cam.point([10,855]);await cam.finish(3);await p.context().close()
}

try {
  if(part==='drawing'||part==='all') await drawing()
  if(part==='color'||part==='all') await colorDrawing()
  if(part==='title'||part==='all') await title()
  if(part==='atlas'||part==='all') await atlas()
  if(part==='stars'||part==='all') await stars()
  for(const skin of skins) if(part===skin||part==='all') await rosette(skin)
  if(part==='circuit'||part==='all') await circuit()
  if(part==='nest'||part==='all') await nest()
} finally { await browser.close() }
