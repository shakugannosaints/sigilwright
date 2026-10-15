import '../../src/content'
import {Game} from '../../src/core/economy/game'
import {R} from '../../src/core/registry'
import {deserialize} from '../../src/core/save/save'
import graduation from '../../src/content/migrations/graduation-v1.json'
import {addSpatial} from '../../src/core/spatial/ops'
import {emptySpatialDoc,type SolidKind} from '../../src/core/spatial/types'
import {emptyWorldLayout} from '../../src/core/spatial/worldTypes'
import {TERNARY_ELEMENTS} from '../../src/core/sigil/types'
import {TERNARY_RECIPES} from '../../src/content/economy/dimension'
const choices=[['tetrahedron','cube','icosahedron'],['tetrahedron','cube','octahedron'],['tetrahedron','icosahedron','octahedron'],['cube','icosahedron','octahedron']] as SolidKind[][]
const centers=[{x:.33,y:.33,z:.33},{x:.33,y:-.33,z:-.33},{x:-.33,y:.33,z:-.33},{x:-.33,y:-.33,z:.33}]
export function buildWorldRoute(route:'geometry'|'rings'|'furnaces',existing?:Game){
 const g=existing??new Game(deserialize(JSON.stringify(graduation.state)));if(!existing){for(const r of R.research.all())if(r.campaign==='dimension')g.state.research.push(r.id);for(const r of R.rules.all())g.state.rules[r.id]='mastered'}
 // The new fixed world demand is calibrated against the graduation production chain.
 // Retain its paid amplifier/routing chain while replacing the generators with internal spatial sources.
 const retained=g.state.blueprint.nodes.filter(n=>n.type!=='sigil'||n.id.startsWith('gp-amp-')),alive=new Set(retained.map(n=>n.id))
 g.state.blueprint={nodes:retained,links:g.state.blueprint.links.filter(l=>alive.has(l.from)&&alive.has(l.to))};g.state.spatialWorld=emptyWorldLayout();for(const f of Object.keys(g.state.familiars))g.state.familiars[f]=false;g.invalidate()
 const nodes:string[]=[]
 for(const [i,solids]of choices.entries()){
  let doc=emptySpatialDoc()
  for(const [j,solid]of solids.entries()){
   const c=route==='geometry'?{x:j===0?.22:0,y:j===1?.22:0,z:j===2?.22:0}:{x:(j-1)*(route==='furnaces'?.066:.251),y:0,z:0}
   doc=addSpatial(doc,'sphere',{...c,r:route==='geometry'?.22:route==='furnaces'?.55*.94:.25})
   if(route==='rings')doc=addSpatial(doc,'circle',{...c,r:.25,rx:j===1?Math.PI/2:0,ry:0,rz:0})
   doc=addSpatial(doc,'solid',{...c,r:route==='geometry'?.22:route==='furnaces'?.55:.25,rx:0,ry:0,rz:0},{solid})
  }
  const did=g.createDesign(route+i,doc),node=g.addNode('sigil',0,0,did)!;if(g.deployWorldNode(node,{...(route==='furnaces'?Object.fromEntries(Object.entries(centers[i]).map(([k,v])=>[k,v*.12/.33])):centers[i]),scale:1}))throw new Error('Deployment permission');nodes.push(node)
  if(route==='furnaces'){const recipe=TERNARY_RECIPES.findIndex(r=>r.product===TERNARY_ELEMENTS[i]&&r.ingredients.length===3),furnace=g.addNode('fusion3',0,0,undefined,{recipe})!;for(const p of R.nodes.must('sigil').ports(g.state.blueprint.nodes.find(n=>n.id===node)!,g.nodeEnv(g.state.blueprint.nodes.find(n=>n.id===node)!)))if(p.dir==='out')g.connect(node,p.id,furnace,'in');nodes[i]=furnace}
 }
 const aether=g.createDesign('aether',addSpatial(addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.27}),'solid',{x:0,y:0,z:0,r:.27,rx:0,ry:0,rz:0},{solid:'dodecahedron'})),an=g.addNode('sigil',0,0,aether)!;g.deployWorldNode(an,{x:0,y:0,z:0,scale:1});nodes.push(an)
 const support=g.createDesign('support',addSpatial(emptySpatialDoc(),'sphere',{x:0,y:0,z:0,r:.96})),sn=g.addNode('sigil',0,0,support)!;g.replaceWorldLayout({...g.state.spatialWorld,placements:[...g.state.spatialWorld.placements,{node:sn,pose:{x:0,y:0,z:0,scale:1},role:'support'}]})
 const core=g.ensureWorldCore();if(core){for(const id of [...nodes,g.state.spatialWorld.hub!])for(const p of R.nodes.must(g.state.blueprint.nodes.find(n=>n.id===id)!.type).ports(g.state.blueprint.nodes.find(n=>n.id===id)!,g.nodeEnv(g.state.blueprint.nodes.find(n=>n.id===id)!)))if(p.dir==='out')g.connect(id,p.id,core,'in');g.setNodeCfg(core,{externalOpen:0})}
 if(core){g.disconnect(g.state.blueprint.links.filter(l=>l.to===core||l.from==='gp-amp-10').map(l=>l.id));g.connect('gp-amp-10','out',core,'in');g.connect(core,'out','gp-split','in')}
 for(const id of [...nodes,g.state.spatialWorld.hub!]){const node=g.state.blueprint.nodes.find(n=>n.id===id)!;for(const p of R.nodes.must(node.type).ports(node,g.nodeEnv(node)))if(p.dir==='out')g.connect(id,p.id,'gp-merge','in')}
 return g
}
