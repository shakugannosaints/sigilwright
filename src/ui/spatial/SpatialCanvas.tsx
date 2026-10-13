import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { spatialDrawing } from '../../core/spatial/drawing'
import { center3, rotate3, v3 } from '../../core/spatial/math'
import type { SolidKind, SpatialObject, SpatialResult, SpatialSigilDoc, V3 } from '../../core/spatial/types'
import { solidGeometry } from '../../core/spatial/solids'
import type { Params, SigilDoc } from '../../core/sigil/types'
import { t } from '../../i18n'
import { wheelGesture } from '../kit/wheelGesture'
import { resolveSpatial } from '../../core/spatial/ops'

export type SpatialView='free'|'front'|'back'|'left'|'right'|'top'|'bottom'|'plane'
export interface SpatialCanvasProps {
  doc:SpatialSigilDoc;version:string;lookup:(id:string)=>SigilDoc|undefined;analysis?:SpatialResult
  selected:string[];highlight:string[];hidden:Set<string>;solo?:string;mode:'draw'|'observe';tool:string
  solid:SolidKind
  gizmo:'translate'|'rotate'|'scale';snap:boolean;editable:boolean;clip?:number;view:SpatialView;viewTick:number
  select(id?:string,extend?:boolean):void;draw(a:V3,b:V3):void
  beginTransform():void;transform(id:string,p:Params):void;endTransform():void
}
type Controller={update(p:SpatialCanvasProps):void;dispose():void}
const to3=(p:V3)=>new THREE.Vector3(p.x,p.y,p.z)
const plain=(p:THREE.Vector3):V3=>v3(p.x,p.y,p.z)

export function SpatialCanvas(props:SpatialCanvasProps) {
  const host=useRef<HTMLDivElement>(null),controller=useRef<Controller>(undefined),latest=useRef(props),[error,setError]=useState(false)
  latest.current=props
  useEffect(()=>{
    if(!host.current)return
    try{controller.current=createCanvas(host.current,()=>latest.current);controller.current.update(latest.current)}catch(error){console.error('[spatial canvas]',error);setError(true)}
    return ()=>{controller.current?.dispose();controller.current=undefined}
  },[])
  useEffect(()=>controller.current?.update(props),[props.doc,props.version,props.analysis,props.selected,props.highlight,props.hidden,props.solo,props.mode,props.tool,props.gizmo,props.snap,props.clip,props.viewTick,props.editable])
  return <div className="spatial-canvas" ref={host} data-spatial-canvas>
    {error&&<p className="spatial-canvas-error" role="alert">{t('spatial.webglError')}</p>}
    <span className="spatial-canvas-hint">{t(props.mode==='draw'?'spatial.drawHint':'spatial.observeHint')}</span>
  </div>
}
function createCanvas(host:HTMLDivElement,get:()=>SpatialCanvasProps):Controller {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.localClippingEnabled=true
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label',t('spatial.canvas'));host.prepend(canvas)
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1.5,1.5,1.5,-1.5,.01,100)
  camera.position.set(2.5,1.8,2.5);camera.lookAt(0,0,0)
  const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=false;orbit.minZoom=.25;orbit.maxZoom=30
  const gizmo=new TransformControls(camera,canvas),target=new THREE.Object3D(),helper=gizmo.getHelper()
  scene.add(target,helper);gizmo.attach(target);gizmo.enabled=false;helper.visible=false
  const root=new THREE.Group(),markers=new THREE.Group(),transient=new THREE.Group(),grid=new THREE.GridHelper(2,20,0x71686c,0x38333c)
  grid.rotation.x=Math.PI/2;scene.add(root,markers,transient,grid)
  const boundary=new THREE.Group()
  for(const axis of [0,1,2]){const ps=Array.from({length:97},(_,i)=>{const a=i*Math.PI*2/96;return axis===0?new THREE.Vector3(Math.cos(a),Math.sin(a),0):axis===1?new THREE.Vector3(Math.cos(a),0,Math.sin(a)):new THREE.Vector3(0,Math.cos(a),Math.sin(a))})
    boundary.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps),new THREE.LineBasicMaterial({color:0x998875,transparent:true,opacity:.22}))) }
  scene.add(boundary)
  const raycaster=new THREE.Raycaster();raycaster.params.Line={threshold:.015}
  const objects=new Map<string,THREE.Group>(),bodies=new Map<string,string>();let currentDoc:SigilDoc|undefined,currentVersion='',frame=0,disposed=false,lastView=-1,lastPlane='',transforming=false
  let transformBase:SpatialObject|undefined
  let start:{point:V3;x:number;y:number;id:number}|undefined;const touches=new Set<number>()
  const request=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera)})}
  const disposeObject=(o:THREE.Object3D)=>o.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material){const ms=Array.isArray(mesh.material)?mesh.material:[mesh.material];ms.forEach(m=>m.dispose())}})
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.left=-1.4*w/h;camera.right=1.4*w/h;camera.top=1.4;camera.bottom=-1.4;camera.updateProjectionMatrix();request()}
  const observer=new ResizeObserver(resize);observer.observe(host)
  const group=(id:string)=>{let g=objects.get(id);if(!g){g=new THREE.Group();g.userData.id=id;objects.set(id,g);root.add(g)}return g}
  const line=(g:THREE.Group,ps:V3[],guide=false,color?:string)=>{
    const mat=new THREE.LineBasicMaterial({color:color??(guide?0x73949b:0xddbca1),transparent:true,opacity:guide?.35:.9})
    mat.userData.baseColor=mat.color.clone()
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps.map(to3)),mat))
  }
  const clearDraft=()=>{if(transient.children.length){disposeObject(transient);transient.clear();request()}}
  const update=(props:SpatialCanvasProps)=>{
    if(currentDoc!==props.doc||currentVersion!==props.version) {
      const resolved=resolveSpatial(props.doc).objects,alive=new Set(resolved.map(o=>o.id))
      for(const [id,g]of objects)if(!alive.has(id)){disposeObject(g);root.remove(g);objects.delete(id);bodies.delete(id)}
      for(const object of resolved) {
        const signature=JSON.stringify([object.kind,object.p,object.solid,object.guide,object.kind==='planar'||object.kind==='reference'?props.version:''])
        if(bodies.get(object.id)===signature)continue
        const old=objects.get(object.id);if(old){disposeObject(old);root.remove(old);objects.delete(object.id)}
        const single={...props.doc,spatial:{...props.doc.spatial,objects:[{...object,bind:undefined}]}}
        const drawing=spatialDrawing(single,props.lookup)
        for(const p of drawing.paths){const g=group(p.ids[0]);if(p.points.length===1){const dot=new THREE.Mesh(new THREE.SphereGeometry(.008,8,6),new THREE.MeshBasicMaterial({color:0xddbca1}));dot.position.copy(to3(p.points[0]));g.add(dot)}else line(g,p.points,p.guide,p.color)}
        for(const s of drawing.spheres) {
        const g=group(s.ids[0]),sphere=new THREE.Mesh(new THREE.SphereGeometry(s.r,24,16),new THREE.MeshBasicMaterial({color:0xa9cbbb,transparent:true,opacity:.035,depthWrite:false,side:THREE.DoubleSide}))
        sphere.position.copy(to3(s.c));g.add(sphere)
        for(const axis of [0,1,2])line(g,Array.from({length:65},(_,i)=>{const a=i*Math.PI*2/64;return v3(s.c.x+(axis===2?0:s.r*Math.cos(a)),s.c.y+(axis===1?0:s.r*Math.sin(a)),s.c.z+(axis===0?0:axis===1?s.r*Math.sin(a):s.r*Math.cos(a)))}))
        }
        bodies.set(object.id,signature)
      }
      currentDoc=props.doc;currentVersion=props.version
    }
    for(const [id,g] of objects) {
      g.visible=!props.hidden.has(id)&&(!props.solo||props.solo===id)
      const active=props.selected.includes(id)||props.highlight.some(h=>h===id||h.startsWith(`${id}/`))
      g.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.material)return;const mat=mesh.material as THREE.LineBasicMaterial
        if(mat.color){if(active)mat.color.set(0xf3d180);else if(mat.userData.baseColor)mat.color.copy(mat.userData.baseColor);else mat.color.set(0xbcaaa1)}
        mat.clippingPlanes=props.clip===undefined?[]:[new THREE.Plane(new THREE.Vector3(0,0,-1),props.clip)]
      })
    }
    for(const o of markers.children)disposeObject(o);markers.clear()
    for(const f of props.analysis?.fusions??[])for(const p of f.points) {
      if(f.spheres.some(id=>props.hidden.has(id))||props.solo&&!f.spheres.includes(props.solo))continue
      const marker=new THREE.Mesh(new THREE.SphereGeometry(.012,8,6),new THREE.MeshBasicMaterial({color:0x8cdfcf}));marker.position.copy(to3(p));markers.add(marker)
    }
    const plane=props.doc.spatial.workPlane;grid.position.copy(to3(center3(plane)));grid.quaternion.setFromEuler(new THREE.Euler(plane.rx??0,plane.ry??0,plane.rz??0,'ZYX')).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2))
    orbit.enableRotate=props.mode==='observe';orbit.enablePan=true;orbit.enabled=!transforming
    gizmo.setMode(props.gizmo);gizmo.setTranslationSnap(props.snap?.01:null);gizmo.setRotationSnap(props.snap?Math.PI/12:null)
    const chosen=props.doc.spatial.objects.find(o=>o.id===props.selected[0])
    const enabled=props.editable&&props.mode==='draw'&&props.tool==='select'&&!!chosen&&!chosen.bind&&chosen.kind!=='segment'&&props.selected.length===1
    gizmo.enabled=enabled;helper.visible=enabled
    if(chosen&&!transforming){target.position.copy(to3(center3(chosen.p)));target.rotation.set(chosen.p.rx??0,chosen.p.ry??0,chosen.p.rz??0,'ZYX');target.scale.setScalar(1)}
    const planeKey=JSON.stringify(plane)
    if(lastView!==props.viewTick||props.view==='plane'&&lastPlane!==planeKey) {
      lastView=props.viewTick;lastPlane=planeKey;const views:Record<string,THREE.Vector3>={free:new THREE.Vector3(2.5,1.8,2.5),front:new THREE.Vector3(0,0,3),back:new THREE.Vector3(0,0,-3),left:new THREE.Vector3(-3,0,0),right:new THREE.Vector3(3,0,0),top:new THREE.Vector3(0,3,0),bottom:new THREE.Vector3(0,-3,0)}
      let pos=views[props.view]??to3(rotate3(v3(0,0,3),plane));const origin=props.view==='plane'?to3(center3(plane)):new THREE.Vector3()
      camera.position.copy(pos.add(origin));camera.up.set(0,1,0);if(props.view==='top'||props.view==='bottom')camera.up.set(0,0,-1);else if(props.view==='plane')camera.up.copy(to3(rotate3(v3(0,1,0),plane)))
      orbit.target.copy(origin);camera.lookAt(origin);camera.zoom=1;camera.updateProjectionMatrix();orbit.update()
    }
    request()
  }
  const screen=(event:PointerEvent)=>{const r=canvas.getBoundingClientRect();return new THREE.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1)}
  const point=(event:PointerEvent):V3|undefined=>{
    raycaster.setFromCamera(screen(event),camera);const props=get(),p=props.doc.spatial.workPlane,n=to3(rotate3(v3(0,0,1),p)),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(n,to3(center3(p))),result=raycaster.ray.intersectPlane(plane,new THREE.Vector3())
    if(!result)return
    if(props.snap) {
      const rect=canvas.getBoundingClientRect(),candidates=[...props.analysis?.contacts.map(c=>c.point)??[],...props.doc.spatial.objects.flatMap(o=>o.kind==='segment'?[v3(o.p.ax,o.p.ay,o.p.az),v3(o.p.bx,o.p.by,o.p.bz)]:[center3(o.p)])]
      let best:V3|undefined,distance=18
      for(const c of candidates){if(Math.abs(plane.distanceToPoint(to3(c)))>1e-8)continue;const q=to3(c).project(camera),d=Math.hypot((q.x-screen(event).x)*rect.width/2,(q.y-screen(event).y)*rect.height/2);if(d<distance){best=c;distance=d}}
      if(best)return best
      result.set(Math.round(result.x*100)/100,Math.round(result.y*100)/100,Math.round(result.z*100)/100)
      // Grid rounding is projected back onto the chosen plane, so oblique work planes stay exact.
      plane.projectPoint(result,result)
    }
    return plain(result)
  }
  const down=(e:PointerEvent)=>{
    touches.add(e.pointerId);if(touches.size>1){start=undefined;clearDraft();return}
    const p=get();if(p.mode==='observe'||e.button!==0||gizmo.axis)return
    if(p.tool!=='select'&&(e.ctrlKey||e.metaKey||e.shiftKey))return
    const q=point(e);if(!q)return
    start={point:q,x:e.clientX,y:e.clientY,id:e.pointerId}
  }
  const move=(e:PointerEvent)=>{
    const s=start,p=get();if(!s||s.id!==e.pointerId||p.mode!=='draw'||p.tool==='select'||transforming)return
    const q=point(e);if(!q)return;clearDraft()
    const origin=to3(s.point),r=Math.max(.01,origin.distanceTo(to3(q))),plane=p.doc.spatial.workPlane
    if(p.tool==='segment')line(transient,[s.point,q])
    else if(p.tool==='solid'){
      const g=solidGeometry(p.solid),vs=g.vertices.map(v=>plain(to3(rotate3(v,plane)).multiplyScalar(r).add(origin)))
      for(const [a,b]of g.edges)line(transient,[vs[a],vs[b]])
    }else for(const axis of p.tool==='sphere'?[0,1,2]:[0])line(transient,Array.from({length:33},(_,i)=>{const angle=i*Math.PI*2/32,v=axis===0?v3(r*Math.cos(angle),r*Math.sin(angle),0):axis===1?v3(r*Math.cos(angle),0,r*Math.sin(angle)):v3(0,r*Math.cos(angle),r*Math.sin(angle));return plain(to3(rotate3(v,plane)).add(origin))}))
    request()
  }
  const up=(e:PointerEvent)=>{
    touches.delete(e.pointerId);const s=start;start=undefined;clearDraft();if(!s||s.id!==e.pointerId||transforming)return
    const p=get();if(p.mode!=='draw')return
    if(p.tool==='select') {
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)>8)return
      raycaster.setFromCamera(screen(e),camera);raycaster.params.Line={threshold:.02/camera.zoom}
      const hits=raycaster.intersectObjects(root.children,true);let id:string|undefined
      for(const hit of hits){let o:THREE.Object3D|null=hit.object;while(o&&!o.userData.id)o=o.parent;if(o&&o.visible&&!p.hidden.has(o.userData.id)&&(!p.solo||p.solo===o.userData.id)){id=o.userData.id;break}}
      p.select(id,e.shiftKey);return
    }
    const q=point(e);if(q)p.draw(s.point,q)
  }
  const cancel=(e:PointerEvent)=>{touches.delete(e.pointerId);start=undefined;clearDraft()}
  const wheel=(e:WheelEvent)=>{
    const gesture=wheelGesture(e,host.clientHeight);e.preventDefault();e.stopImmediatePropagation()
    if(gesture.zoom) {camera.zoom=Math.max(.25,Math.min(30,camera.zoom*Math.exp(-gesture.delta*.001)));camera.updateProjectionMatrix()}
    else {const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1)
      const shift=right.multiplyScalar(-(gesture.dx??0)*.003/camera.zoom).add(up.multiplyScalar((gesture.dy??0)*.003/camera.zoom));camera.position.add(shift);orbit.target.add(shift)}
    orbit.update();request()
  }
  const objectChange=()=>{const p=get(),o=transformBase;if(!o||!transforming)return
    const next:Params={x:target.position.x,y:target.position.y,z:target.position.z,rx:target.rotation.x,ry:target.rotation.y,rz:target.rotation.z}
    if(p.gizmo==='scale'){const factor=gizmo.axis==='Y'?target.scale.y:gizmo.axis==='Z'?target.scale.z:target.scale.x;if(o.p.r!==undefined)next.r=o.p.r*factor;if(o.p.scale!==undefined)next.scale=o.p.scale*factor}
    p.transform(o.id,next)
  }
  const dragging=(event:{value:unknown})=>{transforming=!!event.value;orbit.enabled=!transforming;start=undefined;if(transforming){transformBase=get().doc.spatial.objects.find(o=>o.id===get().selected[0]);get().beginTransform()}else{transformBase=undefined;target.scale.setScalar(1);get().endTransform()}request()}
  const lost=(e:Event)=>{e.preventDefault();start=undefined},restored=()=>{resize();request()}
  orbit.addEventListener('change',request);gizmo.addEventListener('change',request);gizmo.addEventListener('objectChange',objectChange);gizmo.addEventListener('dragging-changed',dragging)
  canvas.addEventListener('pointerdown',down);document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',cancel,true)
  canvas.addEventListener('wheel',wheel,{passive:false,capture:true});canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored)
  resize()
  return {update,dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();orbit.dispose();gizmo.dispose()
    document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('wheel',wheel,true)
    canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);disposeObject(scene);renderer.dispose();canvas.remove()}}
}
