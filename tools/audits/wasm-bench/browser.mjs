import samples from './samples.generated.json';
import wasmUrl from './kernel.generated.wasm?url';
import {findIntersticesUncached as original} from '../../../src/content/rules/chapter2';
import {findIntersticesUncached as hybrid} from './interstice.generated';
import {curvesPath} from '../../../src/ui/sigil/render';
import {pack,flatMembership,unpack,wasmBridge,stats} from './bridge.mjs';
const status=document.querySelector('#status'),output=document.querySelector('#result');
const pause=()=>new Promise(r=>setTimeout(r,25));
const timed=(fn,n=5)=>{const times=[];let value;for(let i=0;i<n;i++){const t=performance.now();value=fn();times.push(performance.now()-t)}return {stats:stats(times),value}};
function draw(ctx,curves,p,scale){
 ctx.clearRect(0,0,640,640);ctx.strokeStyle='#e4c87c';ctx.lineWidth=.7;ctx.beginPath();
 let j=0;for(const c of curves){const x=p[j++],y=p[j++];if(c.t==='circle'){const r=c.r*scale;ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,Math.PI*2)}else{ctx.moveTo(x,y);ctx.lineTo(p[j++],p[j++])}}ctx.stroke();
}
function coordinates(curves){return Float64Array.from(curves.flatMap(c=>c.t==='circle'?[c.c.x,c.c.y]:c.t==='seg'?[c.a.x,c.a.y,c.b.x,c.b.y]:[c.o.x,c.o.y,c.o.x+c.d.x*3,c.o.y+c.d.y*3]));}
function jsProject(p,out,a,b,x,y){for(let i=0;i<p.length;i+=2){out[i]=x+a*p[i]-b*p[i+1];out[i+1]=y+b*p[i]+a*p[i+1]}return out;}
async function frames(fn,n=60){const cpu=[],interval=[];let previous;for(let i=0;i<n;i++){await new Promise(r=>requestAnimationFrame(r));const now=performance.now();if(previous)interval.push(now-previous);previous=now;const t=performance.now();fn(i);cpu.push(performance.now()-t)}return {cpu:stats(cpu),interval:stats(interval)}}
document.querySelector('#run').onclick=async()=>{
 const results={userAgent:navigator.userAgent,hardwareConcurrency:navigator.hardwareConcurrency,viewport:[innerWidth,innerHeight,devicePixelRatio],samples:[]};
 try{
 const bytes=await(await fetch(wasmUrl)).arrayBuffer();const t=performance.now();const {instance}=await WebAssembly.instantiate(bytes);results.wasmInitMs=performance.now()-t;results.wasmBytes=bytes.byteLength;const w=wasmBridge(instance);
 if(location.search.includes('numeric')){await numericTest(w,results);status.textContent='完成';output.textContent=JSON.stringify(results,null,2);return;}
 if(location.search.includes('render')){await renderTest(w,results);status.textContent='完成';output.textContent=JSON.stringify(results,null,2);return;}
 // Boundary and degeneracy probes compare the exact acceptance mask.
 const probes=[{x:0,y:.002},{x:0,y:.002+Number.EPSILON},{x:0,y:.002-Number.EPSILON},{x:1.002,y:0},{x:0,y:0},{x:-.002,y:0}];
 const probeLines=[{t:'seg',a:{x:0,y:0},b:{x:1,y:0}},{t:'seg',a:{x:0,y:0},b:{x:0,y:0}},{t:'ray',o:{x:0,y:0},d:{x:1,y:0}}];
 const probe=pack(probes,probeLines);results.boundaryMasksEqual=flatMembership(probe.p,probe.l,.002).every((v,i)=>v===w.membership(probe.p,probe.l,.002)[i]);
 for(const s of samples){
  status.textContent=`计算测试：${s.name}`;await pause();
  const f={...s.features,ctx:{precision:.02}},r={name:s.name,baseline:s.baseline};
  // Capture the exact deduplicated production inputs once; algorithm otherwise unchanged.
  let input;const reference=hybrid(f,[3,4,6],(points,lines,tol)=>{input={...pack(points,lines),tol};return unpack(flatMembership(input.p,input.l,tol),points.length,lines.length)});
  if(input){
   const resident=w.resident(input.p,input.l);
   const mask=flatMembership(input.p,input.l,input.tol),wm=w.membership(input.p,input.l,input.tol);
   r.membershipEqual=mask.length===wm.length&&mask.every((v,i)=>v===wm[i]);r.membershipPairs=mask.length;r.dedupPoints=input.p.length/2;r.straightLines=input.l.length/5;
   for(let i=0;i<3;i++){flatMembership(input.p,input.l,input.tol);resident.run(input.tol)}
   r.flatJsKernel=timed(()=>flatMembership(input.p,input.l,input.tol),7).stats;
   r.wasmResidentKernel=timed(()=>resident.run(input.tol),7).stats;
   r.wasmTransferKernel=timed(()=>w.membership(input.p,input.l,input.tol),7).stats;
   r.pack=timed(()=>pack(Array.from(input.p).reduce((a,v,i)=>{if(i%2===0)a.push({x:v,y:input.p[i+1]});return a},[]),f.active.filter(s=>!s.geom.arc&&!s.geom.curve).flatMap(s=>s.geom.curves.filter(c=>c.t!=='circle'))),7).stats;
   resident.dispose();
  }
  const base=timed(()=>original(f,[3,4,6]),3);
  const flat=timed(()=>hybrid(f,[3,4,6],(p,l,t)=>{const b=pack(p,l);return unpack(flatMembership(b.p,b.l,t),p.length,l.length)}),3);
  const wasm=timed(()=>hybrid(f,[3,4,6],(p,l,t)=>{const b=pack(p,l);return unpack(w.membership(b.p,b.l,t),p.length,l.length)}),3);
  r.intersticeOriginal=base.stats;r.intersticeFlatJs=flat.stats;r.intersticeWasm=wasm.stats;
  r.coreCount=base.value.length;r.outputEqual=JSON.stringify(base.value)===JSON.stringify(flat.value)&&JSON.stringify(base.value)===JSON.stringify(wasm.value)&&JSON.stringify(reference)===JSON.stringify(base.value);
  const variants={original:()=>original(f,[3,4,6]),flatCsr:()=>hybrid(f,[3,4,6],(p,l,t)=>{const b=pack(p,l);return flatMembership(b.p,b.l,t,true)}),wasmCsr:()=>hybrid(f,[3,4,6],(p,l,t)=>{const b=pack(p,l);return w.csr(b.p,b.l,t)})};
  const variantTimes={original:[],flatCsr:[],wasmCsr:[]};
  for(let i=0;i<5;i++)for(const k of (i%2?['wasmCsr','flatCsr','original']:['original','flatCsr','wasmCsr'])){
    status.textContent=`完整间隙对照：${s.name} ${k} ${i+1}/5`;await pause();
    const t=performance.now(),value=variants[k]();variantTimes[k].push(performance.now()-t);
    if(JSON.stringify(value)!==JSON.stringify(base.value))throw new Error(`CSR output mismatch ${s.name} ${k}`);
  }
  r.csrComparison=Object.fromEntries(Object.entries(variantTimes).map(([k,v])=>[k,stats(v)]));
  const curves=f.active.flatMap(s=>s.geom.curves),p=coordinates(curves),o=new Float64Array(p.length),proj=w.projector(p);
  r.pathSerialization=timed(()=>f.active.map(s=>curvesPath(s.geom.curves)),7).stats;
  for(let j=0;j<4;j++)for(let i=0;i<100;i++){jsProject(p,o,170,.1,320,320);proj.run(170,.1,320,320)}
  r.projectionJs=timed(()=>{for(let i=0;i<100;i++)jsProject(p,o,170,.1,320,320)},7).stats;
  r.projectionWasm=timed(()=>{for(let i=0;i<100;i++)proj.run(170,.1,320,320)},7).stats;
  const wp=proj.run(170,.1,320,320);jsProject(p,o,170,.1,320,320);r.projectionEqual=o.every((v,i)=>Math.abs(v-wp[i])<=1e-10);
  status.textContent=`渲染测试：${s.name}`;await pause();
  const ctx=document.querySelector('#paint').getContext('2d',{willReadFrequently:true});
  const renderJs=i=>draw(ctx,curves,jsProject(p,o,170+i*.01,0,320,320),170+i*.01);
  const renderWasm=i=>draw(ctx,curves,proj.run(170+i*.01,0,320,320),170+i*.01);
  renderJs(0);const px=ctx.getImageData(0,0,640,640).data;renderWasm(0);const wx=ctx.getImageData(0,0,640,640).data;r.pixelsEqual=px.every((v,i)=>v===wx[i]);
  r.renderJs=timed(()=>{renderJs(0);ctx.getImageData(0,0,640,640)},9).stats;
  r.renderWasm=timed(()=>{renderWasm(0);ctx.getImageData(0,0,640,640)},9).stats;
  r.framesJs=await frames(renderJs);r.framesWasm=await frames(renderWasm);
  // Existing renderer can retain Path2D and let Canvas apply the view transform.
  const paths=f.active.map(s=>new Path2D(curvesPath(s.geom.curves)));
  const cached=i=>{ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,640,640);ctx.setTransform(170+i*.01,0,0,170+i*.01,320,320);ctx.lineWidth=.7/(170+i*.01);for(const p of paths)ctx.stroke(p);ctx.setTransform(1,0,0,1,0,0)};
  r.framesCachedCanvas=await frames(cached);
  proj.dispose();results.samples.push(r);output.textContent=JSON.stringify(results,null,2);await pause();
 }
 status.textContent='完成';output.textContent=JSON.stringify(results,null,2);
 }catch(e){status.textContent='失败';output.textContent=String(e.stack||e)}
};

async function numericTest(w,results){
 for(const s of samples){
  const f={...s.features,ctx:{precision:.02}},r={name:s.name,active:f.active.length},times={js:[],wasm:[]};let expected,maxError=0;
  for(let i=0;i<5;i++)for(const k of (i%2?['wasm','js']:['js','wasm'])){
   status.textContent=`数字间隙解算：${s.name} ${k} ${i+1}/5`;await pause();
   const t=performance.now(),value=k==='js'?original(f,[3,4,6]):hybrid(f,[3,4,6],undefined,(...args)=>w.solve(...args));times[k].push(performance.now()-t);
   if(k==='js')expected=value;
   if(k==='wasm'){
    if(value.length!==expected.length)throw new Error(`Core count mismatch ${s.name}: ${value.length}/${expected.length}`);
    for(let j=0;j<value.length;j++){
     const a=value[j],b=expected[j];if(a.sides!==b.sides||JSON.stringify(a.vertices)!==JSON.stringify(b.vertices)||JSON.stringify(a.lines)!==JSON.stringify(b.lines))throw new Error(`Ownership/order mismatch ${s.name} #${j}`);
     const error=Math.max(Math.abs(a.r-b.r),Math.abs(a.center.x-b.center.x),Math.abs(a.center.y-b.center.y));maxError=Math.max(maxError,error);if(error>1e-12)throw new Error(`Numeric mismatch ${s.name} #${j}: ${error}`);
    }
   }
  }
  r.js=stats(times.js);r.wasm=stats(times.wasm);r.coreCount=expected.length;r.maxNumericError=maxError;r.wasmLinearMemoryBytes=w.memoryBytes();r.equivalent=true;results.samples.push(r);output.textContent=JSON.stringify(results,null,2);
 }
}

async function renderTest(w,results){
 for(const s of samples){
  status.textContent=`默认 Canvas 渲染：${s.name}`;await pause();
  const curves=s.features.active.flatMap(s=>s.geom.curves),p=coordinates(curves),o=new Float64Array(p.length),proj=w.projector(p);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=640;document.querySelector('#paint').replaceWith(canvas);canvas.id='paint';
  const ctx=canvas.getContext('2d');
  const js=i=>draw(ctx,curves,jsProject(p,o,170+i*.01,0,320,320),170+i*.01);
  const wasm=i=>draw(ctx,curves,proj.run(170+i*.01,0,320,320),170+i*.01);
  const jsTimes=[],wasmTimes=[],intervals=[];let previous;
  for(let i=0;i<120;i++){
   await new Promise(r=>requestAnimationFrame(r));const now=performance.now();if(previous)intervals.push(now-previous);previous=now;
   const t=performance.now();(i%2?wasm:js)(i);(i%2?wasmTimes:jsTimes).push(performance.now()-t);
  }
  // Readback can change Chrome's canvas backend. Keep fidelity verification on
  // an explicitly software canvas, separate from the default-context frame run.
  const checkCanvas=document.createElement('canvas');checkCanvas.width=checkCanvas.height=640;const check=checkCanvas.getContext('2d',{willReadFrequently:true});
  jsProject(p,o,170,0,320,320);const mapped=proj.run(170,0,320,320);const coordinatesEqual=o.every((v,i)=>v===mapped[i]);
  draw(check,curves,o,170);const px=check.getImageData(0,0,640,640).data;draw(check,curves,mapped,170);const wx=check.getImageData(0,0,640,640).data;
  const r={name:s.name,defaultCanvas:true,js:stats(jsTimes),wasm:stats(wasmTimes),interval:stats(intervals),coordinatesEqual,pixelComparisonContext:'software Canvas (frame timing uses default Canvas)',pixelsEqual:px.every((v,i)=>v===wx[i])};proj.dispose();results.samples.push(r);output.textContent=JSON.stringify(results,null,2);
 }
}
