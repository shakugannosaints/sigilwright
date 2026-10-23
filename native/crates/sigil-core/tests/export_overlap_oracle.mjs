import {createServer} from 'vite';import{writeFileSync,readFileSync}from'node:fs';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../../../../',import.meta.url));const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false}});
try{const{coreOverlap,overlapHighlights}=await server.ssrLoadModule('/src/core/sigil/overlap.ts');let seq=0;
const polygon=(cx,cy,r,n=3,rot=0,extra={})=>{let id=`k${seq++}`;const vertices=Array.from({length:n},(_,i)=>({x:cx+r*Math.cos(rot+2*Math.PI*i/n),y:cy+r*Math.sin(rot+2*Math.PI*i/n)}));return{id,kind:'polygon',rule:'core.tri',element:'fire',base:1,shapeIds:[`s${id}`],center:{x:cx,y:cy},vertices,edges:vertices.map((p,i)=>[p,vertices[(i+1)%n]]),circumR:r,sides:n,...extra};};
const disk=(x,y,r,extra={})=>polygon(x,y,r,3,0,{kind:'sub',vertices:[],edges:[],...extra});const spokes=(x,y,r,n=4,rot=0,extra={})=>polygon(x,y,r,n,rot,{kind:'spokes',...extra});const rows=[];
const add=(label,cores)=>{const queries=[[],...cores.slice(0,6).map(c=>[c.id]),cores.map(c=>c.id).slice(0,3),['missing']].map(ids=>({ids,expected:overlapHighlights(cores,ids)}));rows.push({label,cores,expected:coreOverlap(cores),queries});};
add('empty',[]);add('single',[polygon(0,0,.5)]);add('polygon contact',[polygon(-.5,0,.5,4,Math.PI/4),polygon(.5,0,.5,4,Math.PI/4)]);
for(const delta of [0,1e-15,-1e-15,1e-12,-1e-12,.1,-.1]){add(`disks tangent ${delta}`,[disk(0,0,.4),disk(.8+delta,0,.4)]);add(`polygon disk ${delta}`,[polygon(0,0,.6,4,Math.PI/4),disk(.6/Math.sqrt(2)+.2+delta,0,.2)]);add(`spoke face ${delta}`,[spokes(0,0,.5),polygon(.7+delta,0,.2,4,Math.PI/4)]);}
for(const count of [6,7,8,9,10,16])add(`dense ${count}`,Array.from({length:count},(_,i)=>polygon(0,0,.7-i*.01,3,Math.PI*i/7)));
const licensed=polygon(0,0,.5,3,0,{geometryId:'boundary:0'});add('boundary licences',[licensed,{...licensed,id:'alt',element:'water',shapeIds:['alt-shape']},polygon(.1,0,.4)]);
add('exempt first',[{...licensed,id:'exempt',rule:'core.interstice'},licensed,polygon(.1,0,.5)]);add('exempt last',[licensed,polygon(.1,0,.5),{...licensed,id:'exempt',rule:'core.interstice'}]);
add('subgroup',[disk(0,0,.5,{shapeIds:['host']}),disk(0,0,.5,{shapeIds:['host'],element:'water'}),disk(.2,0,.5,{shapeIds:['host2']})]);
add('crossed spokes',[spokes(0,0,.6),spokes(0,0,.6,4,.2)]);add('disjoint spokes',[spokes(-.5,0,.2),spokes(.5,0,.2)]);add('winding reversed',[polygon(0,0,.6),{...polygon(0,0,.6),vertices:[...licensed.vertices].reverse()}]);
add('degenerate',[polygon(0,0,0),disk(0,0,0),{...licensed,vertices:[]}]);
let seed=1011;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};for(let i=0;i<30;i++)add(`seeded ${i}`,Array.from({length:4+i%9},()=>{const x=(rand()-.5)*2,y=(rand()-.5)*2,r=.1+rand()*.6;return rand()<.25?disk(x,y,r):rand()<.3?spokes(x,y,r,3+Math.floor(rand()*5),rand()*Math.PI):polygon(x,y,r,3+Math.floor(rand()*4),rand()*Math.PI);}));
const path='src/core/sigil/overlap.ts';writeFileSync(new URL('./overlap_vectors.json',import.meta.url),JSON.stringify({baseline:'d1667bb6',sourceHash:createHash('sha256').update(readFileSync(root+path)).digest('hex'),rows},null,2)+'\n');console.log(`Exported ${rows.length} physical overlap cases`);
}finally{await server.close();}
