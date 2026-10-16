import type { CommandEnv, ParsedCommand } from './types'
import { BOUNDARY_PAINT_ID, editPaint } from '../paint/edit'
import { ELEMENTS, type ElementId } from '../sigil/types'
import { isSpatial } from '../spatial/types'
import { editStroke } from '../paint/drawing'
import { faceAt, fillArea, paintFaces, paintingPaths, regionFill } from '../paint/areas'
import { R } from '../registry'
import { dist } from '../math/vec'
import { confluenceBandAt } from '../paint/confluence'
import { assertPaintEdit } from '../paint/progression'

/** The command and properties panel use the same permission and interval transaction. */
export function commandPaint(cmd: ParsedCommand, env: CommandEnv) {
  if (!env.paint) throw new Error('paint.editor.studyRequired')
  const objects=isSpatial(env.doc)?env.doc.spatial.objects:env.doc.shapes
  const ids=cmd.positional.includes('boundary')?[BOUNDARY_PAINT_ID]:cmd.refs.length?cmd.refs.map(seq=>objects.find(o=>o.seq===seq)?.id??''):env.selection
  if(!ids.length||ids.some(id=>!id))throw new Error('cmd.msg.pick')
  const color=cmd.named.color??cmd.positional.find(x=>x!=='boundary')
  if(!color||color!=='clear'&&!ELEMENTS.includes(color as ElementId))throw new Error('cmd.paint.invalid')
  const number=(key:string,otherwise:number)=>{const n=cmd.named[key]===undefined?otherwise:env.num(cmd.named[key]);if(n===undefined)throw new Error('cmd.paint.invalid');return n}
  const change={color:color==='clear'?undefined:color as ElementId,strength:number('strength',1),from:number('from',0),to:number('to',1)}
  if(change.to<=change.from)throw new Error('cmd.paint.invalid')
  if(!isSpatial(env.doc))assertPaintEdit(env.paint,change.from===0&&change.to===1?'stroke':'section',change.color)
  return isSpatial(env.doc)?editPaint(env.doc,ids,env.paint,change):editStroke(env.doc,ids,[change],change.color,change.strength)
}
export function commandFill(cmd:ParsedCommand,env:CommandEnv) {
  if(isSpatial(env.doc))throw new Error('paint.editor.planarOnly')
  if (!env.paint) throw new Error('paint.editor.studyRequired')
  const x=env.num(cmd.named.x??'0'),y=env.num(cmd.named.y??'0'),color=cmd.named.color??cmd.positional[0],strength=env.num(cmd.named.strength??'1')
  if(x===undefined||y===undefined||strength===undefined||!color||color!=='clear'&&!ELEMENTS.includes(color as ElementId))throw new Error('cmd.paint.invalid')
  const p={x,y}
  assertPaintEdit(env.paint,cmd.named.range==='confluence'?'confluence':'fill',color==='clear'?undefined:color as ElementId)
  if(env.doc.shapes.some(s=>{const n=!s.guide&&R.primitives.get(s.prim)?.nested?.(s.p);return n&&dist(p,n.c)<n.r-1e-8}))throw new Error('paint.editor.childHint')
  // Console statements are synchronous; dense drawings use the editor's Worker.
  if(env.doc.shapes.reduce((n,s)=>n+paintingPaths(s).length,0)>192)throw new Error('paint.editor.limit')
  if(cmd.named.range!==undefined&&cmd.named.range!=='region'&&cmd.named.range!=='confluence')throw new Error('cmd.paint.invalid')
  if(cmd.named.range==='confluence'){
    const width=env.num(cmd.named.width??'.2')
    if(width===undefined||width<.01||width>.8)throw new Error('cmd.paint.invalid')
    const band=confluenceBandAt(env.doc,p,width)
    if(!band)throw new Error('paint.editor.noConfluence')
    return fillArea(env.doc,band.loops,color==='clear'?undefined:color as ElementId,strength)
  }
  const g=paintFaces(env.doc),r=faceAt(g,p)
  if(g.warning)throw new Error('paint.editor.limit')
  if(!r)throw new Error('paint.editor.open')
  return fillArea(env.doc,regionFill(g,r),color==='clear'?undefined:color as ElementId,strength)
}
