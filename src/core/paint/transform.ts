import { shapePaths, pathPoint } from '../ink/paths'
import { dist } from '../math/vec'
import type { ShapeDef, Xf } from '../sigil/types'
import { paintInterval } from './profile'
import type { PaintBand } from './types'

/** Transport authored arc-length bands with the geometry, including reflected primitive edge ordering. */
export function transformShapePaint(shape: ShapeDef, next: ShapeDef, xf: Xf): PaintBand[] | undefined {
  if (!shape.paint?.length) return shape.paint
  const paths = (s: ShapeDef) => shapePaths(s.prim === 'sub' ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r } } : { ...s, guide: false })
  const before = paths(shape), after = paths(next), origin = xf.point({ x: 0, y: 0 })
  const x = xf.point({ x: 1, y: 0 }), y = xf.point({ x: 0, y: 1 }), mirror = (x.x-origin.x)*(y.y-origin.y)-(x.y-origin.y)*(y.x-origin.x)<0
  let result: PaintBand[] = []
  for (const p of before) for (const band of shape.paint) {
    const lo = Math.max(0, (band.from*p.total-p.offset)/p.length), hi = Math.min(1, (band.to*p.total-p.offset)/p.length)
    if (!(hi>lo)) continue
    const a=xf.point(pathPoint(p,0)),b=xf.point(pathPoint(p,1))
    const q=after.find(q=>p.curve.t==='circle'&&q.curve.t==='circle'
      ? dist(xf.point(p.curve.c),q.curve.c)<1e-7&&Math.abs(p.curve.r*Math.abs(xf.scale)-q.curve.r)<1e-7
      : p.curve.t==='seg'&&q.curve.t==='seg'&&Math.min(dist(a,q.curve.a)+dist(b,q.curve.b),dist(a,q.curve.b)+dist(b,q.curve.a))<1e-7)
    if(!q)continue
    const ranges: [number,number][]=[]
    if(q.curve.t==='circle'){
      const start=xf.point(pathPoint(p,mirror?hi:lo)),phase=((Math.atan2(start.y-q.curve.c.y,start.x-q.curve.c.x)/(Math.PI*2))%1+1)%1,end=phase+hi-lo
      ranges.push([phase,Math.min(1,end)]);if(end>1+1e-12)ranges.push([0,end-1])
    }else if(q.curve.t==='seg'){const reverse=dist(a,q.curve.b)<dist(a,q.curve.a);ranges.push(reverse?[1-hi,1-lo]:[lo,hi])}
    for(const [from,to]of ranges)if(to-from>1e-12)result=paintInterval(result,(q.offset+q.length*from)/q.total,(q.offset+q.length*to)/q.total,band.color,band.strength)
  }
  return result
}
