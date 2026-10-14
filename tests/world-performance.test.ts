import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {spatialBench} from './fixtures/spatialBench'
import {mkdirSync,writeFileSync} from 'node:fs'
it('records the fixed 128/8 and 512/32 spatial workloads, including expanded geometry',()=>{
 const report=[]
 for(const [count,refs]of [[128,8],[512,32]] as const){const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id);for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.state.blueprint={nodes:[],links:[]};g.invalidate();const fixture=spatialBench(count,refs),original=g.createDesign('planar benchmark',fixture.library[1]);const doc={...fixture.doc,spatial:{...fixture.doc.spatial,objects:fixture.doc.spatial.objects.map(o=>o.kind==='planar'?{...o,p:{...o.p,did:Number(original.slice(1))}}:o)}};const start=performance.now(),local=g.analyzeDoc(doc);const standaloneMs=performance.now()-start;const did=g.createDesign('spatial benchmark',doc),node=g.addNode('sigil',0,0,did)!;expect(g.deployWorldNode(node,{x:0,y:0,z:0,scale:1})).toBeUndefined();const before=performance.now(),world=g.worldAnalysis()!,worldMs=performance.now()-before;const hot=performance.now();expect(g.worldAnalysis()).toBe(world);const cachedMs=performance.now()-hot;expect(local.spatial!.complete).toBe(true);expect(world.complete).toBe(true);report.push({objects:count,refs,standaloneMs,worldMs,cachedMs,paths:world.analysis.spatial!.paths.length,points:world.analysis.spatial!.paths.reduce((n,p)=>n+p.points.length,0),cores:world.analysis.spatial!.cores.length,candidates:world.analysis.spatial!.candidateCount,complete:world.complete})}
 if(process.env.DIMENSION_BALANCE_REPORT){mkdirSync('F:/temp/codex/dimension-chapters',{recursive:true});writeFileSync('F:/temp/codex/dimension-chapters/performance.json',JSON.stringify(report,null,2))}
},30000)
