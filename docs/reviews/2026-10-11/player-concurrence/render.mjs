/** Render native current-layer curves and the independently checked contact marks. */
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here=dirname(fileURLToPath(import.meta.url))
const cache=resolve(process.argv[2]??'F:/temp/codex/sigilwright-concurrence-render-20261011')
mkdirSync(cache,{recursive:true})
const data=JSON.parse(readFileSync(join(here,'result.json'),'utf8'))
const server=await createServer({root:process.cwd(),configFile:false,logLevel:'silent',
  server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
let browser
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const native=data.shapes.map(s=>({...s,curves:R.primitives.must(s.prim).geom(s.p).curves}))
  const colors=new Map([['s70','#5b57bd'],['s105','#5b57bd'],['s111','#d98832'],['s112','#d98832'],['s113','#278378'],['s114','#278378']])
  const ox=267,oy=300,scale=192
  const project=(p,cx,cy,k)=>({x:cx+p.x*k,y:cy-p.y*k})
  const curve=(c,cx,cy,k,color,width,extra='')=>{
    if(c.t==='circle') {const p=project(c.c,cx,cy,k);return `<circle cx="${p.x}" cy="${p.y}" r="${c.r*k}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`}
    const a=project(c.t==='seg'?c.a:c.o,cx,cy,k)
    const endpoint=c.t==='seg'?c.b:{x:c.o.x+c.d.x*.14,y:c.o.y+c.d.y*.14}
    const b=project(endpoint,cx,cy,k)
    return `<path d="M${a.x},${a.y} L${b.x},${b.y}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`
  }
  const strokes=native.map(s=>s.curves.map(c=>curve(c,ox,oy,scale,colors.get(s.id)??(s.prim==='sub'?'#bdc5cb':'#7c8790'),s.prim==='ray'?.9:1.1,s.prim==='sub'?'stroke-dasharray="3 4"':'')).join('')).join('')
  const junctions=data.junctions.map(j=>{const p=project(j.p,ox,oy,scale);return `<circle cx="${p.x}" cy="${p.y}" r="2.6" fill="#3984b4"/>`}).join('')
  const numbered=[...data.concurrences].sort((a,b)=>Math.atan2(-b.y,b.x)-Math.atan2(-a.y,a.x))
  const marks=numbered.map((p,i)=>{
    const v=project(p,ox,oy,scale),r=Math.hypot(p.x,p.y),tx=v.x+p.x/r*15,ty=v.y-p.y/r*15
    return `<circle cx="${v.x}" cy="${v.y}" r="5.2" fill="#e5a239" stroke="#fff" stroke-width="1.5"/><text x="${tx}" y="${ty+4}" text-anchor="middle" font-size="12" fill="#995d13" font-weight="600">${i+1}</text>`
  }).join('')
  const zcx=.4084174864,zcy=0,zk=62000,zox=755-zcx*zk,zoy=248+zcy*zk
  const zoom=native.filter(s=>colors.has(s.id)).map(s=>s.curves.map(c=>curve(c,zox,zoy,zk,colors.get(s.id),1.6)).join('')).join('')
  const zoomPoints=data.nearMissExamples.filter(n=>n.p.x>.4).map(n=>{const p=project(n.p,zox,zoy,zk);return `<circle cx="${p.x}" cy="${p.y}" r="4" fill="#fff" stroke="#303940" stroke-width="1.2"/>`}).join('')
  const target=project({x:zcx,y:0},ox,oy,scale)
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600" viewBox="0 0 1000 600">
<title>阵图 75 共点核验：6 处三线共点，54 处交汇，无漏判</title>
<desc>左侧仅显示当前层原生曲线，金色标出六个三线共点。右侧放大外侧不同半径三角形形成的交点，显示第三条边并不经过交点。</desc>
<defs><clipPath id="zoom"><rect x="565" y="125" width="380" height="246" rx="10"/></clipPath></defs>
<rect width="1000" height="600" fill="#f3f5f6"/>
<g font-family="Microsoft YaHei, Segoe UI, sans-serif" fill="#273540">
<text x="34" y="43" font-size="23" font-weight="700">阵图 75 · 共点核验</text>
<text x="34" y="70" font-size="14" fill="#66727d">三线共点 6 处 / 交汇 54 处 / 未发现漏判或多判</text>
<rect x="24" y="92" width="493" height="432" rx="14" fill="#fff" stroke="#e0e5e8"/>
<text x="44" y="120" font-size="13" fill="#66727d">当前层轮廓与交点</text>
${curve({t:'circle',c:{x:0,y:0},r:1},ox,oy,scale,'#cdd5dc',1.2)}
${strokes}${junctions}${marks}
<circle cx="${target.x}" cy="${target.y}" r="11" fill="none" stroke="#dc6b46" stroke-width="1.3"/>
<path d="M${target.x+11},${target.y} L527,${target.y} L550,246" stroke="#dc6b46" stroke-width="1.2" fill="none"/>
<rect x="545" y="92" width="431" height="432" rx="14" fill="#fff" stroke="#e0e5e8"/>
<text x="565" y="119" font-size="14" font-weight="600">右侧交点局部放大 ×323</text>
<rect x="565" y="125" width="380" height="246" rx="10" fill="#f7f8fa"/>
<g clip-path="url(#zoom)">${zoom}${zoomPoints}</g>
<text x="566" y="395" font-size="13" fill="#66727d">每个交点只有两条边相交；第三条边在旁边。</text>
<path d="M568,418 L590,418" stroke="#5b57bd" stroke-width="3"/><text x="600" y="423" font-size="13">s70 / s105：R = 0.7063996744</text>
<path d="M568,445 L590,445" stroke="#d98832" stroke-width="3"/><text x="600" y="450" font-size="13">s111 / s112：R = 0.7074</text>
<path d="M568,472 L590,472" stroke="#278378" stroke-width="3"/><text x="600" y="477" font-size="13">s113 / s114：R = 0.7084</text>
<text x="566" y="507" font-size="13" fill="#66727d">最近的第三条边相距约 0.0005，容差为 0.000001。</text>
<circle cx="44" cy="552" r="5" fill="#e5a239"/><text x="57" y="557" font-size="13">三线共点</text>
<circle cx="169" cy="552" r="3" fill="#3984b4"/><text x="182" y="557" font-size="13">交汇点</text>
<text x="34" y="581" font-size="12" fill="#76828c">图示仅展示当前层几何；子阵内部在各自层结算。此核验不含玩家研究进度与产能上限。</text>
</g></svg>`
  writeFileSync(join(here,'diagram.svg'),svg+'\n')
  const options={headless:true,viewport:{width:1000,height:600},deviceScaleFactor:1}
  browser=await chromium.launchPersistentContext(join(cache,'browser'),options)
    .catch(()=>chromium.launchPersistentContext(join(cache,'browser'),{...options,channel:'msedge'}))
  const page=await browser.newPage()
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`)
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:join(here,'diagram.png')})
  console.log(JSON.stringify({output:join(here,'diagram.png'),svgWidth:1000,svgHeight:600,concurrenceMarks:data.concurrences.length}))
} finally {await browser?.close();await server.close()}
