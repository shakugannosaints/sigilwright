import { chord, type LeyLine, type LeyVec } from './ley'
import { pack, unpack } from '../save/save'

const PREFIX='SWL1.'
const TEXT_LIMIT=128*1024
export const LEY_SHARE_LINE_LIMIT=512
type LineData={a:[number,number];b:[number,number]}
function checked(value:unknown):LineData[] {
  const data=value as {version?:unknown;lines?:unknown}
  if(!data||data.version!==1||!Array.isArray(data.lines)||data.lines.length>LEY_SHARE_LINE_LIMIT)throw new Error('invalid ley lines')
  const point=(v:unknown):v is [number,number]=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n))&&Math.hypot(v[0],v[1])<=1.001
  return data.lines.map((line:unknown)=>{
    const l=line as LineData
    if(!l||!point(l.a)||!point(l.b)||!chord({id:'',a:{x:l.a[0],y:l.a[1]},b:{x:l.b[0],y:l.b[1]}}))throw new Error('invalid ley line geometry')
    return {a:[...l.a],b:[...l.b]}
  })
}
/** Only drawing geometry is shared: no node IDs, positions, artwork or save progress. */
export function exportLeyLines(lines:readonly LeyLine[]):string {
  const value={version:1,lines:lines.map(l=>({a:[l.a.x,l.a.y],b:[l.b.x,l.b.y]}))}
  const data={version:1,lines:checked(value)}
  return pack(PREFIX,JSON.stringify(data))
}
export function importLeyLines(code:string):LeyLine[] {
  const lines=checked(JSON.parse(unpack(PREFIX,code,TEXT_LIMIT)))
  const vec=(p:[number,number]):LeyVec=>({x:p[0],y:p[1]})
  return lines.map((l,i)=>({id:`shared-line-${i+1}`,a:vec(l.a),b:vec(l.b)}))
}
