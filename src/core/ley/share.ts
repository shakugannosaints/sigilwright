import { type LeyLine, type LeyVec } from './ley'
import { validStroke } from './geometry'
import { pack, unpack } from '../save/save'

const PREFIX='SWL1.'
const TEXT_LIMIT=128*1024
export const LEY_SHARE_LINE_LIMIT=512
type LineData={a:[number,number];b:[number,number];kind?:'segment'|'arc';bulge?:number}
function checked(value:unknown,version=1):LineData[] {
  const data=value as {version?:unknown;lines?:unknown}
  if(!data||data.version!==version||!Array.isArray(data.lines)||data.lines.length>LEY_SHARE_LINE_LIMIT)throw new Error('invalid ley lines')
  const point=(v:unknown):v is [number,number]=>Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n))&&Math.hypot(v[0],v[1])<=1.001
  return data.lines.map((line:unknown)=>{
    const l=line as LineData
    if(!l||!point(l.a)||!point(l.b)||(version===1&&(l.kind!==undefined||l.bulge!==undefined))||
      (l.kind!=='arc'&&l.bulge!==undefined)||!validStroke({id:'',a:{x:l.a[0],y:l.a[1]},b:{x:l.b[0],y:l.b[1]},kind:l.kind,bulge:l.bulge}))throw new Error('invalid ley line geometry')
    return {a:[...l.a],b:[...l.b],...(l.kind?{kind:l.kind}:{}),...(l.kind==='arc'?{bulge:l.bulge}:{})}
  })
}
/** Only drawing geometry is shared: no node IDs, positions, artwork or save progress. */
export function exportLeyLines(lines:readonly LeyLine[]):string {
  const version=lines.some(l=>l.kind)?2:1
  const value={version,lines:lines.map(l=>({a:[l.a.x,l.a.y],b:[l.b.x,l.b.y],...(l.kind?{kind:l.kind}:{}),...(l.kind==='arc'?{bulge:l.bulge}:{})}))}
  const data={version,lines:checked(value,version)}
  return pack(version===1?PREFIX:'SWL2.',JSON.stringify(data))
}
export function importLeyLines(code:string):LeyLine[] {
  const version=code.trim().startsWith('SWL2.')?2:1
  const lines=checked(JSON.parse(unpack(version===1?PREFIX:'SWL2.',code,TEXT_LIMIT)),version)
  const vec=(p:[number,number]):LeyVec=>({x:p[0],y:p[1]})
  return lines.map((l,i)=>({id:`shared-line-${i+1}`,a:vec(l.a),b:vec(l.b),...(l.kind?{kind:l.kind}:{}),...(l.kind==='arc'?{bulge:l.bulge}:{})}))
}
