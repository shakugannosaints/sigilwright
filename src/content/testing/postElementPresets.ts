import { elementBases } from '../../core/elements'
import { addShape } from '../../core/sigil/ops'
import { emptyDoc, type ElementId, type SigilDoc } from '../../core/sigil/types'

/** Public, editable planar study. The optimized alternative spends extra real
 * shapes on distinct source cores; it never supplies research or resources. */
export function postElementDoc(element: ElementId, optimized = false): SigilDoc {
  const bases=elementBases(element)
  if(!bases||bases.length<2)throw new Error('Not a composite element')
  let doc=emptyDoc()
  const put=(prim:string,p:Record<string,number>)=>{doc=addShape(doc,prim,p).doc}
  const r=bases.length===3?.38:.46,orbit=bases.length===3?r/Math.sqrt(3):r/2
  bases.forEach((element,i)=>{
    const angle=bases.length===3?Math.PI/2+i*2*Math.PI/3:Math.PI+i*Math.PI
    const cx=orbit*Math.cos(angle),cy=orbit*Math.sin(angle),factor=bases.length===3?1.85:2.1
    put('circle',{cx,cy,r})
    const x=cx*factor,y=cy*factor,R=.075
    if(element==='wind')for(let n=0;n<(optimized?12:6);n++){
      const a=n*2*Math.PI/(optimized?12:6)
      put('segment',{x1:x,y1:y,x2:x+R*Math.cos(a),y2:y+R*Math.sin(a)})
    }else for(let n=0;n<(optimized?3:1);n++){
      put(({fire:'tri',earth:'square',water:'hex'} as Record<string,string>)[element],{cx:x,cy:y,R,rot:angle+n*.17})
    }
    if(optimized){put('circle',{cx:x,cy:y,r:R});put('circle',{cx:x,cy:y,r:R*.5})}
  })
  return doc
}
