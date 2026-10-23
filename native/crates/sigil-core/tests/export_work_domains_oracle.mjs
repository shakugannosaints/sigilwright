import{createServer}from'vite';import{readFileSync,writeFileSync}from'node:fs';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../../../../',import.meta.url));const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false}});
try{
for(const p of['shapes','lines','curves','itri','sub'])await server.ssrLoadModule(`/src/content/primitives/${p}.ts`);
const{buildFeatures}=await server.ssrLoadModule('/src/core/sigil/features.ts');const{outlinesFor,domainGeometry,interweaves}=await server.ssrLoadModule('/src/core/geometry/work-domains.ts');
const seeds=JSON.parse(readFileSync(new URL('./region_vectors.json',import.meta.url))).rows.map(row=>row.input);const rows=[];
for(const input of seeds){const shapes=input.shapes;const doc={shapes,nextSeq:Math.max(0,...shapes.map(s=>s.seq))+1};const f=buildFeatures(doc,{precision:.12},.001);const active=new Set(f.active.flatMap(s=>f.aliases?.get(s.id)??[s.id]));const outlines=outlinesFor(doc,active);rows.push({label:input.label,doc,outlines,domain:domainGeometry(f),interweaves:interweaves(f)});}
const source='src/core/geometry/work-domains.ts';writeFileSync(new URL('./work_domains_vectors.json',import.meta.url),JSON.stringify({baseline:'d1667bb6',sourceHash:createHash('sha256').update(readFileSync(root+source)).digest('hex'),rows})+'\n');console.log(`Exported ${rows.length} work-domain cases; ${rows.reduce((n,r)=>n+r.interweaves.length,0)} processing pairs`);
}finally{await server.close();}
