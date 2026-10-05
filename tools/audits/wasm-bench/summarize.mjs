import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {stats} from './bridge.mjs';
const temp=process.argv[2]||'F:/temp/codex/sigilwright-wasm-bench';
const dest='docs/reviews/2026-10-05/wasm-benchmark';
await fs.mkdir(dest,{recursive:true});
const full=JSON.parse(await fs.readFile(`${temp}/full-results.json`,'utf8'));
const numeric=JSON.parse(await fs.readFile(`${temp}/browser-numeric-results.json`,'utf8'));
const render=JSON.parse(await fs.readFile(`${temp}/browser-render-results.json`,'utf8'));
const csr=JSON.parse(await fs.readFile(`${temp}/browser-csr-results.json`,'utf8'));
const profile=JSON.parse(await fs.readFile(`${temp}/profile.json`,'utf8'));
const files=await fs.readdir(temp);let maxNumericError=0,checkedSummaries=0;
function compare(a,b,p=''){
 if(typeof a==='number'&&typeof b==='number'&&/\.center\.[xy]$|\.circumR$/.test(p)){
  const err=Math.abs(a-b);maxNumericError=Math.max(maxNumericError,err);if(err>1e-12)throw new Error(`Numeric mismatch ${p}`);return;
 }
 if(Array.isArray(a)&&Array.isArray(b)){if(a.length!==b.length)throw new Error(`Length mismatch ${p}`);a.forEach((v,i)=>compare(v,b[i],p+'.'+i));return;}
 if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))compare(a[k],b[k],p+'.'+k);return;}
 if(a!==b)throw new Error(`Result mismatch ${p}: ${a} / ${b}`);
}
for(const name of ['dense755','yantra934']){
 const jsFile=files.find(f=>f.startsWith(`full-${name}-js-`))??files.find(f=>f.startsWith(`canonical-${name}-js-`));const expected=JSON.parse(await fs.readFile(`${temp}/${jsFile}`,'utf8'));
 for(const file of files.filter(f=>f.startsWith(`canonical-${name}-`))){compare(expected,JSON.parse(await fs.readFile(`${temp}/${file}`,'utf8')));checkedSummaries++;}
}
if(!csr.boundaryMasksEqual||csr.samples.some(s=>!s.outputEqual||s.membershipEqual===false)||numeric.samples.some(s=>!s.equivalent)||render.samples.some(s=>s.pixelsEqual===false))throw new Error('Equivalence check failed');
const hashes={};for(const file of ['src/content/rules/chapter2.ts','src/core/sigil/features.ts','src/core/sigil/symmetry-geometry.ts','src/ui/sigil/render.tsx','tools/audits/wasm-bench/kernel.rs'])hashes[file]=createHash('sha256').update(await fs.readFile((process.env.SIGIL_BENCH_SNAPSHOT?process.env.SIGIL_BENCH_SNAPSHOT+'/':'')+file)).digest('hex');
const summaries=['dense755','yantra934'].map(name=>{
 const js=stats(full.filter(s=>s.name===name&&s.mode==='js').map(s=>s.ms+s.initMs)),wasm=stats(full.filter(s=>s.name===name&&s.mode==='wasm').map(s=>s.ms+s.initMs));
 const n=numeric.samples.find(s=>s.name===name),r=render.samples.find(s=>s.name===name);
 return {name,fullJs:js,fullWasm:wasm,fullTimeReduction:1-wasm.medianMs/js.medianMs,fullSpeedup:js.medianMs/wasm.medianMs,intersticeJs:n.js,intersticeWasm:n.wasm,intersticeSpeedup:n.js.medianMs/n.wasm.medianMs,render:r};
});
const result={date:'2026-10-05',cpu:'AMD Ryzen 7 5800X (8 cores / 16 threads)',node:'24.15.0',rust:'1.91.1',context:{wardTier:6,capacity:1e9,precision:.02,symCap:32,junctionCap:40,ruleState:'mastered',tune:'defaults'},browser:numeric.userAgent,viewport:numeric.viewport,wasmBytes:numeric.wasmBytes,hashes,validation:{checkedSummaries,maxNumericError,outputsExact:true,ownershipExact:true,browserPixelsEqual:render.samples.every(s=>s.pixelsEqual===true)},summaries};
await fs.writeFile(`${dest}/summary.json`,JSON.stringify(result,null,2));
for(const file of ['full-results.json','browser-numeric-results.json','browser-render-results.json','browser-csr-results.json','profile.json'])await fs.copyFile(`${temp}/${file}`,`${dest}/${file}`);
console.log(JSON.stringify(result,null,2));
