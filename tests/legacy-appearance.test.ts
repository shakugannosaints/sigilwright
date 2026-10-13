import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { paintInterval,pigmentRGB,inkRGB } from '../src/core/ink/pigment'
import { deserialize,serialize,exportDesign,importDesign } from '../src/core/save/save'
import { buildDesignPackage,exportDesignPackage,importDesignPackage } from '../src/core/save/designPackage'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { addSpatial } from '../src/core/spatial/ops'
import { spatialDrawing } from '../src/core/spatial/drawing'
describe('retained legacy appearance',()=>{
  it('preserves every old binary pigment mixture and ordinary sharing without restoring ink income',()=>{
    for(const [e,pair]of Object.entries({steam:['fire','water'],magma:['fire','earth'],thunder:['water','wind'],dust:['earth','wind']}))expect(pigmentRGB({[pair[0]]:1,[pair[1]]:1})).toEqual(inkRGB(e as 'steam'))
    const g=new Game(),plain=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc,paint={...plain,shapes:plain.shapes.map(s=>paintInterval(s,.1,.6,{fire:20,water:10}))}
    const base=g.economicForDoc(plain)!,colored=g.economicForDoc(paint)!
    expect(colored.output.fire.eq(base.output.fire)).toBe(true)
    const id=g.createDesign('retained color',paint)
    expect(g.inkEditBill(plain,paint)).toEqual({})
    expect(deserialize(serialize(g.state)).designs[id].doc).toEqual(paint)
    expect(importDesign(exportDesign('color',paint)).doc).toEqual(paint)
    expect(importDesignPackage(exportDesignPackage(buildDesignPackage(g.state,[id],'color','design'))).designs[0].doc).toEqual(paint)
    const space=addSpatial(emptySpatialDoc(),'planar',{x:0,y:0,z:0,scale:.5,did:Number(id.slice(1))})
    expect(spatialDrawing(space,id=>g.state.designs[id]?.doc).paths.some(p=>p.color?.startsWith('rgb('))).toBe(true)
  })
})
