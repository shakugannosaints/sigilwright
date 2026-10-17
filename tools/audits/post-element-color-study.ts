import type {Game} from '../../src/core/economy/game'
import {postElementDoc} from '../../src/content/testing/postElementPresets'
import {emptyDoc,type ElementId,type SigilDoc} from '../../src/core/sigil/types'
import {elementBases,elementResearch} from '../../src/core/elements'
import {addShape} from '../../src/core/sigil/ops'
import {editPaint} from '../../src/core/paint/edit'
import {fillArea} from '../../src/core/paint/areas'
import {threefoldLoop} from '../../src/core/paint/confluence'
import {colorCalibrationDoc} from './planar-color-policy'

/** Two explicit legal families; color never changes their geometry or text. */
export function colorStudyFamily(g:Game,element:ElementId,optimized:boolean,synthesis:boolean) {
  if(!g.hasResearch(elementResearch(element)!))throw Error('Unpaid material study source')
  const refs=optimized?8:4,radius=optimized?.4:.95,depth=optimized?10:4
  if(depth>g.economicSubDepth())throw Error('Unpaid reference depth')
  const length=Math.min(36,Math.floor(g.stats.get('ins.slots'))),ids:string[]=[]
  const save=(doc:SigilDoc)=>{
    const words=elementBases(element)!.map(e=>({fire:'ABC',earth:'GHI',water:'DEF',wind:'KLM'})[e]).join(' ')
    if(length>=3)doc={...doc,ins:{text:synthesis?words.repeat(Math.ceil(length/words.length)).slice(0,length):`N${'O'.repeat(length-2)}P`}}
    const id=g.createDesign('Matched '+element+'/'+ids.length,doc);ids.push(id);return id
  }
  let leaf=postElementDoc(element,optimized)
  if(synthesis){
    leaf={...leaf,shapes:leaf.shapes.filter(s=>s.prim!=='circle'||s.p.r<.3)}
    for(const s of [...leaf.shapes])if(['tri','square','hex'].includes(s.prim)){
      const n=s.prim==='tri'?3:s.prim==='square'?4:6
      for(const r of [s.p.R,s.p.R*Math.cos(Math.PI/n)])leaf=addShape(leaf,'circle',{cx:s.p.cx,cy:s.p.cy,r}).doc
    }
  }
  save(leaf)
  for(let d=1;d<=depth;d++){
    let doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.475}).doc
    doc=addShape(doc,'tri',{cx:0,cy:0,R:.475,rot:Math.PI/2}).doc
    for(let i=0;i<refs;i++)doc=addShape(doc,'sub',{did:Number(ids.at(-1)!.slice(1)),cx:0,cy:0,r:radius,rot:i*2*Math.PI/(6*refs)}).doc
    save(doc)
  }
  return {root:ids.at(-1)!,ids,references:refs,radius,depth,optimized,synthesis}
}
export function paintStudyFamily(g:Game,family:ReturnType<typeof colorStudyFamily>,element:ElementId) {
  const ctx=g.ctx().paint;if(!ctx)throw Error('Unpaid paint rights')
  for(const [depth,id]of family.ids.entries()){
    let doc=g.state.designs[id].doc
    if(depth===0){
      for(const shape of doc.shapes)if(shape.prim!=='circle'){
        const e=shape.prim==='tri'?'fire':shape.prim==='square'?'earth':shape.prim==='hex'?'water':'wind'
        doc=editPaint(doc,[shape.id],ctx,{color:e})
      }
      if(!family.synthesis&&ctx.colors.includes(element)){
        const circles=doc.shapes.filter(s=>s.prim==='circle'&&s.p.r>.3).map(s=>({id:s.id,c:{x:s.p.cx,y:s.p.cy},r:s.p.r}))
        if(circles.length===3){const loop=threefoldLoop(circles);if(loop)doc=fillArea(doc,[loop],element,1)}
      }
    }else doc=colorCalibrationDoc(g,doc,family.synthesis?elementBases(element)![0]:element)
    g.saveDesign(id,doc)
  }
}
