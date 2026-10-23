// Diagnose native transcendental implementations against the actual baseline V8.
import{writeFileSync}from'node:fs';
const bits=n=>{const b=new ArrayBuffer(8),d=new DataView(b);d.setFloat64(0,n,false);return d.getBigUint64(0,false).toString(16).padStart(16,'0');};
const values=[-Infinity,-1e308,-1e100,-1e20,-1e10,-1000,-2*Math.PI,-Math.PI,-Math.PI/2,-1,-.79,-.3,-1e-7,-1e-20,-Number.MIN_VALUE,-0,
  0,Number.MIN_VALUE,1e-20,1e-7,.1,.2,.3,.79,1,Math.PI/2,Math.PI,2*Math.PI,1000,1e10,1e20,1e100,1e308,Infinity,NaN];
let seed=0xC0516;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
for(let i=0;i<192;i++)values.push((random()-.5)*10**Math.floor(random()*308));
// Include the exact angles used inside the first zero-tolerance failing rose.
for(let petal=0;petal<6;petal++)for(let i=0;i<=24;i++){
  const half=Math.PI/6,delta=-half+2*half*i/24;
  values.push(3*delta,.3+2*Math.PI*petal/6+delta);
}
const rows=[];
for(const x of values)for(const op of['sin','cos'])rows.push({op,x:bits(x),expected:bits(Math[op](x))});
for(const y of values.slice(0,35))for(const x of values.slice(0,35))rows.push({op:'atan2',x:bits(x),y:bits(y),expected:bits(Math.atan2(y,x))});
for(let i=35;i<values.length;i++)rows.push({op:'atan2',x:bits(values[i]),y:bits(values[(i*17)%values.length]),expected:bits(Math.atan2(values[(i*17)%values.length],values[i]))});
writeFileSync(new URL('transcendental_vectors.json',import.meta.url),JSON.stringify({node:process.version,v8:process.versions.v8,rows})+'\n');
console.log(`Wrote ${rows.length} exact-bit V8 transcendental probes`);
