/** Re-read browser SigilDocs through production primitive geometry, not the saved report's ink. */
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,join,relative} from 'node:path'
import {createServer} from 'vite'
import {addStar,empty} from './amplifier-geometry-study.mjs'
import {inspectInk} from './amplifier-editor-recognition.mjs'
const root=resolve('docs/reviews/2026-10-20/amplifier-geometry/editor'),checks=[],replays=[]
const check=(name,value)=>{assert.ok(value,name);checks.push(name)}
const close=(a,b)=>Math.abs(a-b)<=2e-7*Math.max(1,Math.abs(a),Math.abs(b))
const hash=path=>createHash('sha256').update(readFileSync(path,'utf8').replaceAll('\r\n','\n')).digest('hex')
const files=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]).filter(p=>p.endsWith('.json'))
const server=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom',optimizeDeps:{noDiscovery:true}})
try {
  const {editorInk}=await server.ssrLoadModule('/tools/audits/amplifier-editor-ink.ts')
  for(const path of files(root)) {
    const row=JSON.parse(readFileSync(path,'utf8'));if(!row.doc||!row.report)continue
    const r=inspectInk(editorInk(row.doc)),id=relative(root,path).replaceAll('\\','/')
    check(`${id}: 圆线物理数量`,JSON.stringify(r.counts)===JSON.stringify(row.report.counts))
    check(`${id}: 阵律发现数量与类型`,JSON.stringify(r.units.map(u=>[u.type,u.n,u.k]))===JSON.stringify(row.report.units.map(u=>[u.type,u.n,u.k])))
    check(`${id}: 每组图形质量`,r.units.every((u,i)=>close(u.quality,row.report.units[i].quality)))
    check(`${id}: 全部实际墨迹负载`,close(r.cost.L,row.report.cost.L))
    for(let i=0;i<r.values.length;i++)for(const key of ['m','T','output'])check(`${id}: 输入 ${r.values[i].input} ${key}`,close(r.values[i][key],row.report.values[i][key]))
    replays.push({id,units:r.units.length,circles:r.counts.circles,lines:r.counts.lines})
  }
  for(const [n,k] of [[3,1],[5,2],[6,2],[8,3],[18,8],[24,11],[43,21],[97,48]]) {
    const d=addStar(empty(),n,k,.82,.17),ink={...d,circleIds:['circle'],lineIds:d.lines.map((_,i)=>`line${i}`)},r=inspectInk(ink)
    check(`${n}/${k}: 不借生成器描述发现完整线族`,r.units.length===1&&r.units[0].n===n&&r.units[0].k===k&&r.units[0].quality===1)
    const reverse=inspectInk({...ink,lines:ink.lines.slice().reverse(),lineIds:ink.lineIds.slice().reverse()})
    check(`${n}/${k}: 墨迹顺序不改变收益`,r.values.every((v,i)=>close(v.output,reverse.values[i].output)))
    const split=inspectInk({...ink,lines:ink.lines.flatMap(l=>{const m={x:(l.a.x+l.b.x)/2,y:(l.a.y+l.b.y)/2};return [{a:l.a,b:m},{a:m,b:l.b}]}),lineIds:ink.lines.flatMap((_,i)=>[`line${i}a`,`line${i}b`])})
    check(`${n}/${k}: 精确分段保留识别`,split.units.length===1&&split.units[0].quality===1&&r.values.every((v,i)=>close(v.output,split.values[i].output)))
  }
  const coverage=[]
  for(const id of ['04-three-layers','14-dense-support']) {
    const row=JSON.parse(readFileSync(join(root,id+'.json'),'utf8')),ink=editorInk(row.doc),endpoint=inspectInk(ink),finite=inspectInk(ink,{coverage:'finite'})
    check(`${id}: 证实有限线段覆盖还会发现隐式内封`,finite.units.length>endpoint.units.length)
    coverage.push({id,endpoint:{units:endpoint.units.map(u=>[u.n,u.k]),output:endpoint.values[3].output},finite:{units:finite.units.map(u=>[u.n,u.k]),output:finite.values[3].output}})
  }
  const subset=JSON.parse(readFileSync(join(root,'subset-switch.json'),'utf8')),before=subset.find(r=>r.offset===.004),after=subset.find(r=>r.offset===.00401)
  check('真实属性窗记录证实子循环候选切换跳变',after.value.output>before.value.output*1.3&&before.units[0].n===6&&after.units.length===2&&after.units.every(u=>u.n===3))
  const snaps=JSON.parse(readFileSync(join(root,'dense-snaps.json'),'utf8'))
  check('密集吸附有五次命中和三次误选，未把它们混成识别失败',snaps.filter(r=>Math.abs(r.actual-r.expected)<1e-6).length===5&&snaps.filter(r=>Math.abs(r.actual-r.expected)>1e-3).length===3)
  const primitive=JSON.parse(readFileSync(join(root,'10-primitive-snap.json'),'utf8')),segments=JSON.parse(readFileSync(join(root,'11-segment-snap.json'),'utf8'))
  check('同形状以不同图元绘制的吸附目标不一致',Math.abs(primitive.doc.shapes.at(-1).p.r-segments.doc.shapes.at(-1).p.r)>.05)
  const boundary=[]
  const original=JSON.parse(readFileSync(join(root,'14-dense-support.json'),'utf8')),ink=editorInk(original.doc)
  const coalesced={...ink,circles:ink.circles.filter((c,i)=>!ink.circles.slice(0,i).some(b=>Math.max(Math.hypot(c.x-b.x,c.y-b.y),Math.abs(c.r-b.r))<1e-6))}
  coalesced.circleIds=coalesced.circles.map((_,i)=>`circle${i}`)
  const originalR=inspectInk(ink),coalescedR=inspectInk(coalesced)
  check('证实浏览器近重复圆会越过试算的数值去重边界',originalR.counts.circles>coalescedR.counts.circles)
  boundary.push({original:{count:originalR.counts.circles,L:originalR.cost.L,output:originalR.values[3].output},coalesced:{tolerance:1e-6,count:coalescedR.counts.circles,L:coalescedR.cost.L,output:coalescedR.values[3].output},note:'Diagnostic comparison only; no drawing or frozen tolerance is modified.'})
  writeFileSync(join(root,'recognition-gaps.json'),JSON.stringify({coverage,subsetSwitch:{before,after,relativeOutputJump:after.value.output/before.value.output-1},duplicateBoundary:boundary},null,2)+'\n')
  const sources=['tools/audits/amplifier-editor-recognition.mjs','tools/audits/amplifier-editor-ink.ts','tools/audits/amplifier-editor-browser.mjs','tools/audits/amplifier-editor-gestures.mjs','tools/audits/amplifier-editor-server.mjs','tools/audits/amplifier-editor-worker.mjs','tests/fixtures/amplifier-editor.tsx','tests/fixtures/amplifier-editor.css','tests/fixtures/amplifier-editor.html','src/ui/studio/StudioCanvas.tsx','src/ui/studio/snap.ts','src/core/sigil/ops.ts','src/content/primitives/shapes.ts','docs/reviews/2026-10-20/amplifier-geometry/v3/model-v3.md','docs/reviews/2026-10-20/amplifier-geometry/v3-1/model-v3-1.md','tools/audits/amplifier-geometry-study-v3.mjs']
  const result={status:'checks passed; integration not accepted',assertions:checks.length,replays,sources:Object.fromEntries(sources.map(p=>[p,hash(p)])),confirmedUnresolved:['same geometry has different snap targets by primitive grouping','maximal parent/subcycle discovery switches discontinuously','endpoint vs finite-coverage discovery changes motifs and rewards','browser near-duplicate ink exceeds the frozen numerical deduplication floor'],checks}
  writeFileSync(join(root,'acceptance.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({status:result.status,assertions:checks.length,replayed:replays.length}))
}finally {await server.close()}
