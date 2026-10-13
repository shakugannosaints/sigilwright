import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { addSpatial } from '../../src/core/spatial/ops'
import { emptySpatialDoc } from '../../src/core/spatial/types'

/** Fixed, mixed geometry fixtures. Counts include references, never generated display vertices. */
export function spatialBench(count:128|512,refs:8|32) {
  let planar=emptyDoc()
  for(let i=0;i<4;i++) {
    planar=addShape(planar,'tri',{cx:0,cy:0,R:.7-i*.13,rot:i*Math.PI/6}).doc
    planar=addShape(planar,'circle',{cx:0,cy:0,r:.7-i*.13}).doc
  }
  const library:Record<number,SigilDoc>={1:planar};let doc=emptySpatialDoc()
  for(let i=0;i<count;i++) {
    const x=(i%8-3.5)*.1,y=(Math.floor(i/8)%8-3.5)*.1,z=(Math.floor(i/64)-3.5)*.1,p={x,y,z,rx:.27,ry:.37,rz:.19}
    if(i<refs)doc=addSpatial(doc,'planar',{...p,scale:.04,did:1})
    else if(i%8===0)doc=addSpatial(doc,'solid',{...p,r:.018},{solid:'cube'})
    else if(i%8===1)doc=addSpatial(doc,'circle',{...p,r:.025})
    else if(i%8===2)doc=addSpatial(doc,'sphere',{...p,r:.035})
    else if(i%8===3)doc=addSpatial(doc,'segment',{ax:x-.02,ay:y,az:z,bx:x+.02,by:y+.01,bz:z+.005})
    else doc=addSpatial(doc,'point',{x,y,z})
  }
  return {doc,library}
}
