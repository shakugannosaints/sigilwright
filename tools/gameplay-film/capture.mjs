import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { midgame } from './stage.mjs'

const [address, directory, part = 'all'] = process.argv.slice(2)
if (!address || !directory) throw new Error('Usage: node capture.mjs <production URL> <plate directory> [opening|later|title]')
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
  await p.locator('#entry-desk[data-phase="landing"]').waitFor({state:'hidden',timeout:50000})
  await p.waitForTimeout(800)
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
  const p=await desk('brass')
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
  const p=await desk('blueprint',set.save)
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

async function title(){
  const p=await desk('default')
  await p.waitForTimeout(1400)
  const cam=await Camera.mount(p)
  cam.begin('title',{title:await box(p,'.entry-word h1:visible'),brand:await box(p,'.entry-brand:visible'),start:await box(p,'.ts-go')})
  await cam.point([10,855]);await cam.finish(3);await p.context().close()
}

try {
  if(part==='opening'||part==='all') await opening()
  if(part==='later'||part==='all') await later()
  if(part==='title'||part==='all') await title()
} finally { await browser.close() }
