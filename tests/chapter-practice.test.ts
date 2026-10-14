import {expect,it} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import graduation from '../src/content/migrations/graduation-v1.json'
import {deserialize} from '../src/core/save/save'
import {addShape} from '../src/core/sigil/ops'
import {emptyDoc} from '../src/core/sigil/types'
import {addSpatial} from '../src/core/spatial/ops'
import {emptySpatialDoc} from '../src/core/spatial/types'
function beginning(){
 const g=new Game(deserialize(JSON.stringify(graduation.state)));g.state.blueprint={nodes:[],links:[]};for(const f of Object.keys(g.state.familiars))g.state.familiars[f]=false;expect(g.research('r.dimension.entry')).toBe(true)
 const source=g.createDesign('triangle',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.2,rot:0}).doc)
 let doc=emptySpatialDoc();for(const [x,rx] of [[-.3,0],[.3,Math.PI/2]])doc=addSpatial(doc,'planar',{x,y:0,z:0,rx,ry:0,rz:0,scale:.5,did:Number(source.slice(1))})
 const did=g.createDesign('oriented sources',doc),node=g.addNode('sigil',0,0,did)!;return {g,node}
}
it('requires new entrants to deploy and run their differently oriented sources',()=>{const {g,node}=beginning();expect(g.rate('fire').gt(0)).toBe(true);g.tick(1);expect(g.state.dimensionProgress.practices.orientation).toBeUndefined();expect(g.deployWorldNode(node)).toBeUndefined();g.tick(1);expect(g.state.dimensionProgress.practices.orientation).toBeDefined()})
it('recovers verifiable running facts for already-paid later-stage drawings',()=>{const {g}=beginning();g.state.research.push('r.dimension.spheres');g.invalidate();g.tick(1);expect(g.state.dimensionProgress.practices.orientation).toBeDefined();expect(g.state.spatialWorld.placements).toHaveLength(0)})
