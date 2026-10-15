import type { CommandEnv, ParsedCommand } from './types'
import { BOUNDARY_PAINT_ID, editPaint } from '../paint/edit'
import { ELEMENTS, type ElementId } from '../sigil/types'
import { isSpatial } from '../spatial/types'

/** The command and properties panel use the same permission and interval transaction. */
export function commandPaint(cmd: ParsedCommand, env: CommandEnv) {
  const objects=isSpatial(env.doc)?env.doc.spatial.objects:env.doc.shapes
  const ids=cmd.positional.includes('boundary')?[BOUNDARY_PAINT_ID]:cmd.refs.length?cmd.refs.map(seq=>objects.find(o=>o.seq===seq)?.id??''):env.selection
  if(!ids.length||ids.some(id=>!id))throw new Error('cmd.msg.pick')
  const color=cmd.named.color??cmd.positional.find(x=>x!=='boundary')
  if(!color||color!=='clear'&&!ELEMENTS.includes(color as ElementId))throw new Error('cmd.paint.invalid')
  const number=(key:string,otherwise:number)=>{const n=cmd.named[key]===undefined?otherwise:env.num(cmd.named[key]);if(n===undefined)throw new Error('cmd.paint.invalid');return n}
  return editPaint(env.doc,ids,env.paint,{color:color==='clear'?undefined:color as ElementId,strength:number('strength',1),from:number('from',0),to:number('to',1)})
}
