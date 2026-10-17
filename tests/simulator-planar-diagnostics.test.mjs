import { expect,it } from 'vitest'
import { simulationLoader } from '../tools/simulator/loader.mjs'

it('keeps canonical output, native delivery, counts and quota when calibration retains only law summaries',async()=>{
  const full=await simulationLoader(),compact=await simulationLoader({paintDetails:'summary'})
  try{
    await full.ssrLoadModule('/src/content/index.ts')
    const {Game}=await full.ssrLoadModule('/src/core/economy/game.ts'),{R}=await full.ssrLoadModule('/src/core/registry/index.ts')
    const {addShape}=await full.ssrLoadModule('/src/core/sigil/ops.ts'),{emptyDoc}=await full.ssrLoadModule('/src/core/sigil/types.ts')
    const {serialize}=await full.ssrLoadModule('/src/core/save/save.ts'),g=new Game()
    g.state.ward=6;g.state.flags.ending=1;g.state.flags['album.0.3']=1
    g.state.research=R.research.all().map(r=>r.id)
    for(const r of R.research.all())if(r.levels)g.state.researchLv[r.id]=r.levels
    g.state.stars=R.stars.all().map(s=>s.id)
    for(const r of R.rules.all())g.state.rules[r.id]='mastered'
    g.invalidate()
    const paint=[{from:0,to:1,color:'fire',strength:1}]
    let root=g.createDesign('leaf',{...addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc})
    for(let depth=0;depth<6;depth++){
      let doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.35,rot:0}).doc
      for(let i=0;i<4;i++)doc=addShape(doc,'sub',{did:Number(root.slice(1)),cx:0,cy:0,r:.95,rot:i*Math.PI/12}).doc
      doc={...doc,paint:{version:1,bands:paint},shapes:doc.shapes.map(s=>({...s,paint}))}
      root=g.createDesign('layer '+depth,doc)
    }
    let amp=emptyDoc()
    for(const [i,r]of [.15,.3,.45].entries()){amp=addShape(amp,'circle',{cx:0,cy:0,r}).doc;amp.shapes[i].paint=[{from:0,to:1,color:i===2?'water':'fire',strength:1}]}
    const aid=g.createDesign('amp',amp)
    g.setBlueprint({nodes:[{id:'g',type:'sigil',design:root,cfg:{combined:1},x:0,y:0},{id:'a',type:'sigil',design:aid,x:1,y:0},{id:'c',type:'condenser',x:2,y:0}],links:[{id:'1',from:'g',fromPort:'out',to:'a',toPort:'in'},{id:'2',from:'a',fromPort:'out',to:'c',toPort:'in'}]})
    const snapshot=serialize(g.state),economic=g.productionShape(root).economy,rate=g.rate('mana').toString()
    await compact.ssrLoadModule('/src/content/index.ts')
    const other=new (await compact.ssrLoadModule('/src/core/economy/game.ts')).Game((await compact.ssrLoadModule('/src/core/save/save.ts')).deserialize(snapshot))
    const reduced=other.productionShape(root).economy
    expect(reduced.output).toEqual(economic.output)
    expect(other.rate('mana').toString()).toBe(rate)
    expect(reduced.paint.used).toBe(economic.paint.used)
    expect(reduced.paint.complete).toBe(economic.paint.complete)
    expect(reduced.paint.contributionSummary).toEqual(economic.paint.contributionSummary)
    expect(reduced.paint.quotaScores).toEqual(economic.paint.quotaScores)
    expect(reduced.paint.lines.length).toBeLessThanOrEqual(8)
    expect(economic.paint.lines.length).toBeGreaterThan(reduced.paint.lines.length)
  }finally{await full.close();await compact.close()}
},30000)
