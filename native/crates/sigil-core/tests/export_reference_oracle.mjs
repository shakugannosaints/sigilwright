// Executes the real ReferenceProgram with a minimal typed-analysis stand-in.
import {createServer} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false}});
try{
 const {ReferenceProgram}=await server.ssrLoadModule('/src/core/sigil/reference-program.ts');
 const empty=extra=>({shapes:[],nextSeq:1,...extra});
 const sub=(did,seq=1,extra={})=>({id:`s${seq}`,seq,prim:'sub',p:{cx:0,cy:0,r:.5,rot:0,did},...extra});
 const withSubs=(ids,extra={})=>({shapes:ids.map((did,i)=>sub(did,i+1)),nextSeq:ids.length+1,...extra});
 const docs=entries=>Object.fromEntries(entries.map(([id,doc])=>[id,{doc}]));
 const entries=object=>Object.entries(object).map(([id,saved])=>[id,saved.doc]);
 const basic=docs([['d0',withSubs([1,1,2])],['d1',empty({name:'alpha'})],['d2',withSubs([3])],['d3',empty({name:'omega'})]]);
 const cycle=docs([['d0',withSubs([1])],['d1',withSubs([0,2])],['d2',empty({name:'leaf'})]]);
 const suites=[
  {label:'lazy children, aliases and cache hits',depth:2,cycles:false,docs:entries(basic),actions:[{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'missing'},{kind:'evaluate',id:'d0',remaining:0},{kind:'evaluate',id:'d0',remaining:-1}]},
  {label:'missing child becomes available and invalidates closure',depth:2,cycles:false,docs:[['d0',withSubs([1])]],actions:[{kind:'evaluate',id:'d0'},{kind:'update',docs:[['d0',withSubs([1])],['d1',empty({name:'new'})]]},{kind:'evaluate',id:'d0'},{kind:'update',docs:[['d0',withSubs([1])],['d1',empty({name:'new'})],['d999',empty({name:'unrelated'})]]},{kind:'evaluate',id:'d0'}]},
  {label:'exact raw parameter/property order participates in keys',depth:1,cycles:false,docs:[['d0',withSubs([1])],['d1',{nextSeq:1,shapes:[],z:2,a:1}]],actions:[{kind:'evaluate',id:'d0'},{kind:'update',docs:[['d0',withSubs([1])],['d1',{shapes:[],nextSeq:1,a:1,z:2}]]},{kind:'evaluate',id:'d0'}]},
  {label:'unauthorized cycles stop by ancestry',depth:4,cycles:false,docs:entries(cycle),actions:[{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'d1'},{kind:'evaluate',id:'d0',ancestors:['unrelated','d1']},{kind:'resolve',id:'d0',doc:withSubs([1,2,1,99])}]},
  {label:'authorized cycles consume finite remaining levels',depth:3,cycles:true,docs:entries(cycle),actions:[{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'d0',ancestors:['d0','d1']},{kind:'resolve',id:'d0',doc:withSubs([0,1,2])}]},
  {label:'lazy builder skips even cyclic child closures',depth:4,cycles:false,docs:[['d0',withSubs([1],{mode:'none'})],['d1',withSubs([0])]],actions:[{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'d0',draft:withSubs([1,99],{mode:'none'})}]},
  {label:'leaf circles retain metadata and remove binding',depth:0,cycles:true,docs:[['d0',{shapes:[sub(1,1,{name:'bound',guide:true,bind:{construct:'rotate',source:'s2',args:{angle:.3}},future:{keep:7},afterBind:[1,2]})],nextSeq:2,purpose:'processing'}]],actions:[{kind:'evaluate',id:'d0'},{kind:'resolve',id:'d0',doc:withSubs([1,1,2])}]},
  {label:'draft replaces only one transaction and closure',depth:2,cycles:false,docs:entries(basic),actions:[{kind:'evaluate',id:'d0',draft:withSubs([1],{name:'draft'})},{kind:'evaluate',id:'d0'},{kind:'evaluate',id:'draft-new',draft:withSubs([2],{name:'new'})}]},
  {label:'reuse checks depth/cycle flags and exact changed contents',depth:2,cycles:false,docs:entries(basic),actions:[{kind:'evaluate',id:'d0'},{kind:'spawn',depth:2,cycles:false,docs:entries(basic),reuse:0},{kind:'evaluate',id:'d0'},{kind:'spawn',depth:1,cycles:false,docs:entries(basic),reuse:0},{kind:'evaluate',id:'d0'},{kind:'spawn',depth:2,cycles:true,docs:entries(basic),reuse:0},{kind:'evaluate',id:'d0'},{kind:'spawn',depth:2,cycles:false,docs:[['d0',withSubs([1])],['d1',empty({name:'replacement'})]],reuse:0},{kind:'evaluate',id:'d0'}]},
  {label:'closure sort uses UTF16, siblings retain first request order',depth:2,cycles:false,docs:[['d10',empty({name:'ten'})],['d2',empty({name:'two'})],['d1',empty({name:'one'})],['root',withSubs([10,2,1,2])]],actions:[{kind:'evaluate',id:'root'},{kind:'resolve',id:'root',doc:withSubs([2,10,2,99,1])}]},
  {label:'one sibling transaction trims only after 1025 bodies',depth:1,cycles:false,docs:[],actions:[{kind:'fillResolve',count:1025}]},
  {label:'combined identity bytes trim after transaction without resetting token counter',depth:1,cycles:false,docs:[['d0',withSubs([1,2])],['d1',empty({internLength:17*1024*1024})],['d2',empty({internLength:17*1024*1024})]],actions:[{kind:'resolve',id:'d0',doc:withSubs([1,2])},{kind:'evaluate',id:'d1'}]},
  {label:'builder exception still executes final trim',depth:1,cycles:false,docs:[['d0',empty({internLength:17*1024*1024,fail:true})]],actions:[{kind:'evaluate',id:'d0'},{kind:'update',docs:[['d0',empty({name:'after error'})]]},{kind:'evaluate',id:'d0'}]},
 ];
 const results=[];
 for(const suite of suites){
  const programs=[],log=[];let active,serial=0;
  const analysis={features:{points:[],shapes:[]},cores:[],lines:[],symmetry:{n:1}};
  const builder=(doc,child,children,outer,step,key)=>{
   const requests=doc.requests??(doc.mode==='none'?[]:doc.shapes.filter(s=>s.prim==='sub').map(s=>s.p.did));
   for(const did of requests)child(did);
   const resolved=[...children].map(([did,body])=>[did,body?.identity??null]);
   const signature=doc.internLength?'L'.repeat(doc.internLength):JSON.stringify([doc,resolved]);
   const identity=active.intern(signature);
   if(doc.fail)throw new Error('intentional fixture failure');
   const body={analysis,identity,serial:++serial};
   log.push({id:step.id,remaining:step.remaining,source:step.source,doc,outer,key,identity,serial:body.serial,children:[...children].map(([did,b])=>[did,b?.serial??null])});
   return body;
  };
  const spawn=(depth,cycles,library,reuse)=>{const p=new ReferenceProgram(docs(library),depth,cycles,builder);if(reuse!==undefined)p.reuse(programs[reuse]);programs.push(p);active=p;};
  spawn(suite.depth,suite.cycles,suite.docs);
  const observations=[];
  const summary=body=>body?{identity:body.identity,serial:body.serial}:null;
  for(const action of suite.actions){let result=null,error=null;
   try{switch(action.kind){
    case'evaluate':result=summary(active.evaluate(action.id,action.draft,action.remaining,action.ancestors??[]));break;
    case'resolve':result=[...active.resolveChildren(action.id,action.doc)].map(([did,body])=>[did,summary(body)]);break;
    case'update':active.updateDocuments(docs(action.docs));break;
    case'spawn':spawn(action.depth,action.cycles,action.docs,action.reuse);break;
    case'fillResolve':{const library=Array.from({length:action.count},(_,i)=>[`d${i+1}`,empty()]);active.updateDocuments(docs(library));result=[...active.resolveChildren('root',withSubs(library.map((_,i)=>i+1)))].map(([did,b])=>[did,summary(b)]);break;}
   }}catch(e){error=e.message;}
   observations.push({result,error,builds:log.length,stats:{memo_entries:active.memo.size,memo_bytes:active.memoBytes,identities:active.identities.size,identity_bytes:active.identityBytes,next_identity:active.nextIdentity},memo_keys:[...active.memo.keys()]});
  }
  results.push({...suite,observations,log});
 }
 const sourceFiles=['src/core/sigil/reference-program.ts','src/core/sigil/cache-weight.ts'];
 writeFileSync(new URL('reference_vectors.json',import.meta.url),JSON.stringify({oracle:'actual TS ReferenceProgram + minimal analysis stand-in',
  source_commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
  source_sha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(root+path)).digest('hex')])),suites:results})+'\n');
 console.log(`Wrote ${results.length} actual ReferenceProgram suites`);
}finally{await server.close();}
