// Fixed-runtime bit oracle for elementary functions used by native economics.
import {writeFileSync} from 'node:fs';
const bytes=new ArrayBuffer(8),view=new DataView(bytes);
const bits=n=>{view.setFloat64(0,n,false);return view.getBigUint64(0,false).toString(16).padStart(16,'0');};
const fromBits=n=>{view.setBigUint64(0,n,false);return view.getFloat64(0,false);};
const adjacent=(n,step)=>{view.setFloat64(0,n,false);return fromBits(view.getBigUint64(0,false)+BigInt(step));};
const inputs=[-Infinity,-Number.MAX_VALUE,-1e100,-1e20,-1000,-745,-710,-709,-100,-66,-12,-2,-1.5,-1,
  -0.9999999999999999,-.75,-.5,-.4375,-.3,-.1,-1e-7,-1e-16,-1e-20,-Number.MIN_VALUE,-0,
  0,Number.MIN_VALUE,1e-320,1e-308,1e-100,1e-20,1e-16,1e-7,.1,.2,.3,.4375,.5,.75,1,1.5,2,3,12,66,100,
  709,709.782712893384,710,745,1000,1e20,1e100,Number.MAX_VALUE,Infinity,NaN];
// Cancellation/normalization boundaries for fdlibm's small and reduced paths.
for(const n of [-1,-.5,-Math.LN2,-Math.LN2/2,0.2928932188134524,0.41421356237309503,
  Math.LN2/2,Math.LN2,1,1.1875,2.4375,2**-29,2**-28,2**-27,2**-54,2**53,2**66,
  -745.1332191019411,709.782712893384]){
  inputs.push(n,adjacent(n,-1),adjacent(n,1));
}
let seed=0xB17A7;
const u32=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0;
for(let e=0;e<2047;e+=17){
  const mantissa=(BigInt(u32()&0xfffff)<<32n)|BigInt(u32());
  const x=fromBits((BigInt(e)<<52n)|mantissa);
  inputs.push(x,-x);
}
for(let i=0;i<192;i++){
  inputs.push(fromBits((BigInt(u32())<<32n)|BigInt(u32())),(u32()/2**32)*2-1,(u32()/2**32)*32-1);
}
const unique=[...new Map(inputs.map(x=>[bits(x),x])).values()];
const ops=['log1p','expm1','log','exp','sqrt','acos','asin','atan'];
const rows=unique.flatMap(x=>ops.map(op=>({op,x:bits(x),expected:bits(Math[op](x))})));
writeFileSync(new URL('elementary_vectors.json',import.meta.url),JSON.stringify({
  node:process.version,v8:process.versions.v8,inputs:unique.length,
  source:'https://github.com/nodejs/node/blob/v24.15.0/deps/v8/src/base/ieee754.cc',rows
})+'\n');
console.log(`Wrote ${rows.length} elementary probes over ${unique.length} distinct inputs`);
