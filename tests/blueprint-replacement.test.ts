import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { addSpatial } from '../src/core/spatial/ops'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { serialize,deserialize } from '../src/core/save/save'

function fixture(){
  const g=new Game();g.state.research.push('r.splitter','r.merger','r.amplifier');g.state.upgrades['u.slots']=3;g.invalidate()
  const a=g.createDesign('first',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:0}).doc)
  const b=g.createDesign('second',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.6,rot:0}).doc)
  const id=g.addNode('sigil',42,84,a,{combined:1})!,sink=g.state.blueprint.nodes.find(n=>n.type==='condenser')!.id
  const wire=g.connect(id,'out',sink,'in')!
  return {g,a,b,id,sink,wire}
}
describe('atomic blueprint node replacement',()=>{
  it('reuses a full slot and preserves node identity, coordinates, settings, valid wires and ley positions',()=>{
    const {g,b,id,wire}=fixture();g.state.upgrades['u.slots']=0;g.invalidate()
    g.setLey({pos:{[id]:{x:.3,y:-.4}},lines:[{id:'line',a:{x:-.5,y:0},b:{x:.5,y:0}}]})
    expect(g.slotsUsed()).toBe(g.slotsMax())
    expect(g.canReplaceNode(id,'sigil',b)).toBe(true)
    let changes=0;g.bus.on('blueprint:change',()=>{changes++;expect(g.state.blueprint.links.some(l=>l.id===wire)).toBe(true)})
    expect(g.replaceNode(id,'sigil',b)).toEqual({kept:1,removed:0})
    expect(g.state.blueprint.nodes.find(n=>n.id===id)).toMatchObject({id,type:'sigil',x:42,y:84,design:b,cfg:{combined:1}})
    expect(g.state.ley.pos[id]).toEqual({x:.3,y:-.4});expect(g.state.ley.lines).toHaveLength(1)
    expect(changes).toBe(1);expect(g.slotsUsed()).toBe(g.slotsMax())
    const restored=new Game(deserialize(serialize(g.state)))
    expect(restored.state.blueprint.links.some(l=>l.id===wire)).toBe(true)
  })
  it('keeps compatible incoming links and drops only disappearing output ports',()=>{
    const {g,id,sink,wire}=fixture(),middle=g.addNode('splitter',130,50)!
    g.disconnect([wire]);const input=g.connect(id,'out',middle,'in')!,output=g.connect(middle,'o1',sink,'in')!
    expect(input&&output).toBeTruthy()
    expect(g.replaceNode(middle,'condenser')).toEqual({kept:1,removed:1})
    expect(g.state.blueprint.links.map(l=>l.id)).toContain(input)
    expect(g.state.blueprint.links.map(l=>l.id)).not.toContain(output)
    expect(g.state.blueprint.nodes.find(n=>n.id===middle)?.cfg).toBeUndefined()
  })
  it('rejects missing drawings, unknown/locked types and no-op replacements without mutations',()=>{
    const {g,id,a}=fixture(),before=serialize(g.state)
    for(const [type,design] of [['missing',undefined],['world-core',undefined],['sigil','d999999'],['sigil',a],['condenser',a]] as const) {
      expect(g.replaceNode(id,type,design)).toBeNull();expect(serialize(g.state)).toBe(before)
    }
  })
  it('preserves unrelated default ley positions when replacing a slot user by a routing node',()=>{
    const {g,id,b}=fixture(),peer=g.addNode('sigil',100,100,b)!,before=g.leyPoints().find(p=>p.id===peer)!
    g.replaceNode(id,'splitter')
    expect(g.leyPoints().find(p=>p.id===peer)).toEqual(before)
  })
  it('keeps only output channels that exist on the replacement drawing',()=>{
    const {g,id,sink,wire}=fixture();g.disconnect([wire]);g.setNodeCfg(id,{combined:0})
    const original=g.connect(id,'fire',sink,'in')!
    expect(original).toBeTruthy()
    g.state.research.push('r.square');g.state.rules['core.square']='mastered';g.invalidate()
    const square=g.createDesign('earth',addShape(emptyDoc(),'square',{cx:0,cy:0,R:.5,rot:0}).doc)
    expect(g.replaceNode(id,'sigil',square)).toEqual({kept:0,removed:1})
    expect(g.state.blueprint.links.some(l=>l.id===original)).toBe(false)
  })
  it('stages an additional generator off when replacing a routing node at full capacity',()=>{
    const {g,b}=fixture();g.state.upgrades['u.slots']=0;g.invalidate()
    const target=g.addNode('splitter',300,200)!
    expect(g.replaceNode(target,'sigil',b)).not.toBeNull()
    expect(g.state.blueprint.nodes.find(n=>n.id===target)?.cfg?.disabled).toBe(1)
    expect(g.slotsUsed()).toBe(g.slotsMax())
  })
  it('enforces unique world apparatus and updates its identity binding when replaced',()=>{
    const {g,sink}=fixture();g.state.research.push('r.dimension.entry');g.invalidate()
    const source=g.addNode('world-source',100,100)!
    expect(source).toBeTruthy();expect(g.state.spatialWorld.hub).toBe(source)
    expect(g.replaceNode(sink,'world-source')).toBeNull()
    expect(g.replaceNode(source,'condenser')).not.toBeNull();expect(g.state.spatialWorld.hub).toBeUndefined()
    expect(g.replaceNode(sink,'world-source')).not.toBeNull();expect(g.state.spatialWorld.hub).toBe(sink)
  })
  it('keeps a compatible spatial placement but archives and detaches it when changed to a planar drawing',()=>{
    const {g,id,b}=fixture()
    const doc=addSpatial(emptySpatialDoc(),'solid',{x:0,y:0,z:0,r:.3,rx:0},{solid:'tetrahedron'})
    const spatial=g.createDesign('spatial',doc)
    g.replaceNode(id,'sigil',spatial)
    const placement={node:id,pose:{x:.2,y:.3,z:.4,rx:0,ry:0,rz:0,scale:1},role:'generator' as const}
    g.state.spatialWorld={...g.state.spatialWorld,placements:[placement]}
    const second=g.createDesign('spatial2',doc)
    g.replaceNode(id,'sigil',second)
    expect(g.state.spatialWorld.placements).toEqual([placement])
    g.replaceNode(id,'sigil',b)
    expect(g.state.spatialWorld.placements).toEqual([])
    expect(g.state.worldPlans?.at(-1)?.placements).toEqual([placement])
  })
})
