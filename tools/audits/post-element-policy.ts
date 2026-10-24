import type { Game } from '../../src/core/economy/game'
import { POST_ELEMENTS } from '../../src/content/economy/post-elements'
import { postElementDoc } from '../../src/content/testing/postElementPresets'
import { emptyDoc, type ElementId, type SigilDoc } from '../../src/core/sigil/types'
import { elementResearch, elementBases } from '../../src/core/elements'
import { addShape } from '../../src/core/sigil/ops'
import { editPaint } from '../../src/core/paint/edit'
import { threefoldLoop } from '../../src/core/paint/confluence'
import { fillArea } from '../../src/core/paint/areas'
import { colorCalibrationDoc } from './planar-color-policy'
import Decimal from 'break_eternity.js'

/** Public ordinary and optimized families. Only drawings are created/edited;
 * all licences, palette rights, research and investments must already be paid. */
export class PostElementSamples {
  private trees = new Map<string,string[]>()
  private painted = new Map<string,string>()
  private raw = new Map<string,SigilDoc>()
  constructor(private g:Game, private optimized:boolean, private progress?:(event:Record<string,unknown>)=>void) {}
  select(element:ElementId, delivered:(root:string)=>Decimal, synthesis=false):{root:string;rate:Decimal;references:number;radius:number;depth:number;synthesis:boolean} {
    const g=this.g
    if(!POST_ELEMENTS.includes(element as typeof POST_ELEMENTS[number])||!g.hasResearch(elementResearch(element)!))throw Error('Unpaid post-element source')
    let best:ReturnType<PostElementSamples['select']>|undefined
    for(const refs of this.optimized?[2,4,8]:[4,8,12])for(const radius of this.optimized?[.4,.6]:[.95]){
      const key=JSON.stringify([element,refs,radius,g.economicSubDepth(),g.stats.get('ins.slots'),synthesis])
      let ids=this.trees.get(key)
      if(!ids){
        const save=(doc:SigilDoc,depth:number)=>{
          this.progress?.({phase:'build',element,refs,radius,depth})
          const length=Math.min(36,Math.floor(g.stats.get('ins.slots')))
          const words=elementBases(element)!.map(e=>({fire:'ABC',earth:'GHI',water:'DEF',wind:'KLM'})[e]).join(' ')
          if(length>=3)doc={...doc,ins:{text:synthesis?words.repeat(Math.ceil(length/words.length)).slice(0,length):`N${'O'.repeat(length-2)}P`}}
          const id=g.createDesign(`毕业后${synthesis?'合成供给':'直产'}样机 · ${element}/${refs}/${radius}/${depth}`,doc)
          this.raw.set(id,doc);for(let pass=0;pass<3;pass++)g.notice(g.analysisFor(id)!)
          return id
        }
        let leaf=postElementDoc(element,this.optimized)
        if(synthesis){
          leaf={...leaf,shapes:leaf.shapes.filter(s=>s.prim!=='circle'||s.p.r<.3)}
          for(const shape of [...leaf.shapes])if(['tri','square','hex'].includes(shape.prim)){
            const sides=shape.prim==='tri'?3:shape.prim==='square'?4:6
            for(const r of [shape.p.R,shape.p.R*Math.cos(Math.PI/sides)])leaf=addShape(leaf,'circle',{cx:shape.p.cx,cy:shape.p.cy,r}).doc
          }
        }
        ids=[save(leaf,0)]
        for(let depth=1;depth<=g.economicSubDepth();depth++){
          let doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.475}).doc
          doc=addShape(doc,'tri',{cx:0,cy:0,R:.475,rot:Math.PI/2}).doc
          for(let i=0;i<refs;i++)doc=addShape(doc,'sub',{did:Number(ids.at(-1)!.slice(1)),cx:0,cy:0,r:radius,rot:i*2*Math.PI/(6*refs)}).doc
          ids.push(save(doc,depth))
        }
        this.trees.set(key,ids)
      }
      const rights=JSON.stringify(g.ctx().paint)
      for(const [depth,id]of ids.entries())if(this.painted.get(id)!==rights){
        let doc=this.raw.get(id)!
        const ctx=g.ctx().paint
        if(depth===0&&ctx){
          // The source shapes keep their real primary colors. Product color
          // is used only after its material study and star were purchased.
          for(const shape of doc.shapes)if(shape.prim!=='circle'){
            const color=shape.prim==='tri'?'fire':shape.prim==='square'?'earth':shape.prim==='hex'?'water':'wind'
            if(ctx.colors.includes(color))doc=editPaint(doc,[shape.id],ctx,{color})
          }
          if(!synthesis&&ctx.colors.includes(element)&&ctx.tools?.includes('fill')){
            const circles=doc.shapes.filter(s=>s.prim==='circle'&&s.p.r>.3).map(s=>({id:s.id,c:{x:s.p.cx,y:s.p.cy},r:s.p.r}))
            if(circles.length===3){const loop=threefoldLoop(circles);if(loop)doc=fillArea(doc,[loop],element,1)}
          }
        }else doc=colorCalibrationDoc(g,doc,synthesis?elementBases(element)![0]:element)
        g.saveDesign(id,doc);this.painted.set(id,rights)
      }
      for(const [depth,root]of ids.entries()){
        const rate=delivered(root)
        if(!best||rate.gt(best.rate))best={root,rate,references:refs,radius,depth,synthesis}
      }
    }
    if(!best||!best.rate.gt(0))throw Error(`No planar delivery for ${element}`)
    delivered(best.root);return best
  }
}
