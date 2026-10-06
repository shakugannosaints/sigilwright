import fs from 'node:fs';
import path from 'node:path';
const out=process.env.SIGIL_AUDIT_OUT;
if(!out) throw new Error('Set SIGIL_AUDIT_OUT to the completed run directory.');
const read=n=>JSON.parse(fs.readFileSync(path.join(out,n),'utf8'));
const median=xs=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const summary={samples:[],profiles:[]};
for(const name of ['dense755','yantra934']){
 const rows=[1,2,3].map(i=>read(`${name}-${i}.json`)), warm=rows.flatMap(x=>x.warmMs),trans=rows.flatMap(x=>x.transport);
 summary.samples.push({name,head:rows[0].head,shapes:rows[0].shapes,active:rows[0].active,points:rows[0].points,cores:rows[0].cores,
 coldMedianMs:median(rows.map(x=>x.coldMs)),coldRangeMs:[Math.min(...rows.map(x=>x.coldMs)),Math.max(...rows.map(x=>x.coldMs))],warmMedianMs:median(warm),warmRangeMs:[Math.min(...warm),Math.max(...warm)],
 packMedianMs:median(trans.map(x=>x.packMs)),cloneMedianMs:median(trans.map(x=>x.cloneMs)),unpackMedianMs:median(trans.map(x=>x.unpackMs)),v8Bytes:trans[0].v8Bytes,
 canonicalSHA256:[...new Set(rows.map(x=>x.canonicalSHA256))],docSHA256:rows[0].docSHA256});
 const p=read(`${name}-profile.cpuprofile`), row=read(`${name}-profile.json`), byId=new Map(p.nodes.map(n=>[n.id,n])),parent=new Map();
 for(const n of p.nodes)for(const c of n.children??[])parent.set(c,n.id);
 const buckets={symmetry:0,interstice:0,features:0,named:0,otherRulesAndSettlement:0,gc:0,other:0};
 const self=new Map();
 for(let i=0;i<p.samples.length;i++){
  const id=p.samples[i],dt=(p.timeDeltas?.[i]??0)/1000,leaf=byId.get(id).callFrame;
  const frames=[];let cursor=id;while(cursor!==undefined){frames.push(byId.get(cursor).callFrame.functionName);cursor=parent.get(cursor)}
  const category=leaf.functionName==='(garbage collector)'?'gc':frames.includes('buildSymmetryGeometry')?'symmetry':frames.includes('findIntersticesUncached')?'interstice':frames.includes('buildFeaturesUncached')?'features':frames.includes('recognizeNamed')?'named':frames.includes('analyzeMeasured')?'otherRulesAndSettlement':'other';
  buckets[category]+=dt;
  const key=`${leaf.functionName} ${leaf.url}`;self.set(key,(self.get(key)??0)+dt);
 }
 const total=Object.values(buckets).reduce((a,b)=>a+b,0);
 summary.profiles.push({name,coldMs:row.coldMs,sampledMs:total,buckets:Object.fromEntries(Object.entries(buckets).map(([k,ms])=>[k,{ms,percent:ms/total*100}])),
  topRules:Object.entries(row.rules).sort((a,b)=>b[1]-a[1]).slice(0,12),topNamed:Object.entries(row.named).sort((a,b)=>b[1]-a[1]).slice(0,8),
  topWarmRules:Object.entries(row.warmRules??{}).sort((a,b)=>b[1]-a[1]).slice(0,12),topWarmNamed:Object.entries(row.warmNamed??{}).sort((a,b)=>b[1]-a[1]).slice(0,8)});
}
fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
