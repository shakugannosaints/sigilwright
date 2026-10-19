import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {analyze} from './amplifier-geometry-study.mjs'
import {evaluateV3,bestAt,profileOut} from './amplifier-geometry-study-v3.mjs'

const hash=p=>createHash('sha256').update(readFileSync(p,'utf8').replace(/\r\n/g,'\n')).digest('hex')
export function acceptV3({profile='v3'}={}) {
  const OUT=profileOut(profile)
  const r=JSON.parse(readFileSync(`${OUT}/results.json`,'utf8')),precision=JSON.parse(readFileSync(`${OUT}/precision-probes.json`,'utf8')),tools=JSON.parse(readFileSync(`${OUT}/tool-checks.json`,'utf8'))
  assert.equal(hash(`${OUT}/model-${profile}.md`),r.modelSha256)
  let checks=1
  if(r.parentModelSha256){assert.equal(hash(`${profileOut('v3')}/model-v3.md`),r.parentModelSha256);checks++}
  for(const row of [...r.winners,...r.efficiencyWinners,...r.familyBest,...(r.samePoolV3Winners??[])]) {
    const rowProfile=row.id.startsWith('same-pool-v3-')?'v3':profile
    const base=analyze(row.source,true),e=evaluateV3(row.source,base,{fine:true,profile:rowProfile}),v=bestAt(e,row.stats.input)
    for(const [key,value] of Object.entries({output:v.output,m:v.g.m,T:v.g.T,Q:v.g.Q,a:v.g.a,H:v.g.H,G:v.g.G,load:e.cost.L,eta:e.cost.eta})) {
      assert(Math.abs(row.stats[key]-value)<2e-7*Math.max(1,Math.abs(value)),`${row.id} ${key} export/reimport drift`);checks++
    }
    assert(e.legal,`${row.id} is not physically eligible`);checks++
    assert.equal(row.stats.circles,e.d.circles.length);assert.equal(row.stats.lines,e.d.lines.length);checks+=2
  }
  for(const [file,expected] of Object.entries(tools.sourceHashes)){assert.equal(hash(file),expected,`${file} changed after tool acceptance`);checks++}
  assert(precision.passed&&tools.passed);checks++
  for(const c of r.casual)if(c.target!==null){assert.equal(c.count,300);assert.equal(c.passed,300);checks+=2}
  const comparison=[]
  for(const I of r.inputs) {
    const top=r.winners.find(w=>w.stats.input===I),rows=r.familyBest.filter(w=>w.stats.input===I)
    const choices=[['星封',w=>w.stats.H===0&&w.stats.G===0&&w.stats.type.includes('星封')],['递阶',w=>w.stats.type==='递阶'],['拱卫',w=>w.stats.G>0&&w.stats.H===0],['递阶＋拱卫',w=>w.stats.G>0&&w.stats.H>0]]
    for(const [route,test] of choices) {
      const row=rows.filter(test).sort((a,b)=>b.stats.output-a.stats.output)[0]
      if(row)comparison.push({input:I,route,id:row.id,label:row.label,output:row.stats.output,load:row.stats.load,m:row.stats.m,T:row.stats.T,netRatio:(row.stats.output-I)/(top.stats.output-I)})
    }
  }
  const fixedAblations=[]
  for(const route of ['递阶','拱卫']) {
    const choices=comparison.filter(r=>r.route===route).sort((a,b)=>b.netRatio-a.netRatio),choice=choices[0],row=r.familyBest.find(r=>r.id===choice.id)
    const e=evaluateV3(row.source,undefined,{fine:true,profile,disabled:[route==='递阶'?'chain':'guard']})
    fixedAblations.push({route,input:choice.input,label:choice.label,output:choice.output,without:bestAt(e,choice.input).output,disabled:route==='递阶'?'chain':'guard'})
  }
  const hybrid=comparison.filter(r=>r.route==='递阶＋拱卫'&&r.input>=320).sort((a,b)=>b.netRatio-a.netRatio)[0]
  if(hybrid)for(const disabled of ['chain','guard']) {
    const row=r.familyBest.find(r=>r.id===hybrid.id),e=evaluateV3(row.source,undefined,{fine:true,profile,disabled:[disabled]})
    fixedAblations.push({route:hybrid.route,input:hybrid.input,label:hybrid.label,output:hybrid.output,without:bestAt(e,hybrid.input).output,disabled})
  }
  const files=['tools/audits/amplifier-geometry-study.mjs','tools/audits/amplifier-geometry-study-v1.mjs','tools/audits/amplifier-geometry-study-v2.mjs','tools/audits/amplifier-geometry-study-v3.mjs','tools/audits/amplifier-geometry-probes-v3.mjs','tools/audits/amplifier-geometry-tool-check-v3.mjs','tools/audits/amplifier-geometry-tool-fixtures-v3.ts','docs/reviews/2026-10-20/amplifier-geometry/v3/model-v3.md',...(profile==='v3-1'?['docs/reviews/2026-10-20/amplifier-geometry/v3-1/model-v3-1.md']:[])]
  const result={passed:true,checks,modelSha256:r.modelSha256,sourceHashes:Object.fromEntries(files.map(p=>[p,hash(p)])),comparison,fixedAblations,
    runtime:process.version,inputHashes:{v2Model:hash('docs/reviews/2026-10-20/amplifier-geometry/v2-1/model-v2-1.md'),v2Results:hash('docs/reviews/2026-10-20/amplifier-geometry/v2-1/results.json'),...(profile==='v3-1'?{v3SeedResults:hash(`${profileOut('v3')}/results.json`)}:{})},
    boundaries:['No global optimum proof','Candidate-provided motif proposals, not arbitrary-drawing discovery','Pure actual editor APIs, not browser pointer acceptance','No live game integration or deployment']}
  writeFileSync(`${OUT}/acceptance.json`,JSON.stringify(result)+'\n');console.log(JSON.stringify({checks,comparison,fixedAblations},null,2));return result
}
if(process.argv[1]?.endsWith('amplifier-geometry-accept-v3.mjs'))acceptV3({profile:process.argv.includes('--guard-scale')?'v3-1':'v3'})
