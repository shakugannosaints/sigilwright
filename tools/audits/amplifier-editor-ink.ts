/** Actual primitive curves only. Kept separate so saved browser drawings can be replayed independently. */
import '../../src/content/primitives/shapes'
import '../../src/content/primitives/lines'
import {R} from '../../src/core/registry'
import type {SigilDoc} from '../../src/core/sigil/types'
export function editorInk(doc:SigilDoc) {
  const circles:{x:number;y:number;r:number}[]=[],lines:{a:{x:number;y:number};b:{x:number;y:number}}[]=[],circleIds:string[]=[],lineIds:string[]=[],unsupported:string[]=[]
  for(const s of doc.shapes)if(!s.guide) {
    if(s.prim==='sub'){unsupported.push(s.id);continue}
    for(const c of R.primitives.must(s.prim).geom(s.p).curves) {
      if(c.t==='circle'){circles.push({...c.c,r:c.r});circleIds.push(s.id)}
      else if(c.t==='seg'){lines.push({a:c.a,b:c.b});lineIds.push(s.id)}
      else unsupported.push(s.id)
    }
  }
  if(unsupported.length)throw new Error(`本轮试验仅支持圆与有限线段。请移除曲线或子阵笔画 ${[...new Set(unsupported)].join('、')} 后重试，画稿已保留。`)
  return {circles,lines,circleIds,lineIds}
}
