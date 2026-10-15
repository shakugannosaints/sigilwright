import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { spatialDrawing } from '../../core/spatial/drawing'
import { ELEMENT_COLORS } from '../../core/elements'
import { add3,basis3,center3,dist3,dot3,inverseRotate3,rotate3,scale3,sub3,transform3,v3 } from '../../core/spatial/math'
import type { SolidKind, SpatialObject, SpatialResult, SpatialSigilDoc, V3 } from '../../core/spatial/types'
import { solidGeometry } from '../../core/spatial/solids'
import type { Params, SigilDoc } from '../../core/sigil/types'
import { t } from '../../i18n'
import { wheelGesture } from '../kit/wheelGesture'
import { useDevice } from '../kit/device'
import { currentWorkPlane, resolveSpatial } from '../../core/spatial/ops'
import { objectCenter, spatialTransformChanges, type SpatialTransform } from './spatialTransforms'

export type SpatialView='free'|'front'|'back'|'left'|'right'|'top'|'bottom'|'plane'
export interface SpatialCanvasProps {
  doc:SpatialSigilDoc;version:string;lookup:(id:string)=>SigilDoc|undefined;analysis?:SpatialResult
  selected:string[];highlight:string[];hidden:Set<string>;locked:Set<string>;showGrid:boolean;showBoundary:boolean;mode:'draw'|'observe';tool:string
  solid:SolidKind
  gizmo:'translate'|'rotate'|'scale';snap:boolean;editable:boolean;clip?:number;view:SpatialView;viewTick:number;planeLevel?:number;fitMode?:'view'|'all'|'selected'
  select(id?:string,extend?:boolean):void;selectMany(ids:string[],extend?:boolean):void;draw(a:V3,b:V3):void
  beginTransform():void;transform(id:string,p:Params):void;transformMany?(changes:{id:string;p:Params}[]):boolean;endTransform(cancel?:boolean):void
  camera?:import('../../core/economy/types').SpatialEditorState['camera'];cameraChanged?(camera:NonNullable<import('../../core/economy/types').SpatialEditorState['camera']>,rotated:boolean):void
  navigate?(view:SpatialView):void;fit?(mode:'all'|'selected'):void
}
type Controller={update(p:SpatialCanvasProps):void;dispose():void}
const to3=(p:V3)=>new THREE.Vector3(p.x,p.y,p.z)
const plain=(p:THREE.Vector3):V3=>v3(p.x,p.y,p.z)

export function SpatialCanvas(props:SpatialCanvasProps) {
  const mobile=useDevice(s=>s.mobile)
  const host=useRef<HTMLDivElement>(null),controller=useRef<Controller>(undefined),latest=useRef(props),[error,setError]=useState(false)
  latest.current=props
  useEffect(()=>{
    if(!host.current)return
    try{controller.current=createCanvas(host.current,()=>latest.current);controller.current.update(latest.current)}catch(error){console.error('[spatial canvas]',error);setError(true)}
    return ()=>{controller.current?.dispose();controller.current=undefined}
  },[])
  useEffect(()=>controller.current?.update(props),[props.doc,props.version,props.analysis,props.selected,props.highlight,props.hidden,props.locked,props.showGrid,props.showBoundary,props.mode,props.tool,props.gizmo,props.snap,props.clip,props.viewTick,props.editable,props.planeLevel,props.fitMode])
  return <div className={`spatial-canvas ${props.mode==='observe'?'observing':props.tool!=='select'?'drawing':''}`} ref={host} data-spatial-canvas>
    {error&&<p className="spatial-canvas-error" role="alert">{t('spatial.webglError')}</p>}
    <span className="spatial-canvas-hint">{t(mobile?'spatial.touchHint':props.mode==='draw'?'spatial.canvasHint':'spatial.observeHint')}</span>
  </div>
}
function createCanvas(host:HTMLDivElement,get:()=>SpatialCanvasProps):Controller {
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.localClippingEnabled=true
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('aria-label',t('spatial.canvas'));host.prepend(canvas)
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1.5,1.5,1.5,-1.5,.01,100)
  camera.up.set(0,0,1);camera.position.set(2.5,-2.5,1.8);camera.lookAt(0,0,0)
  const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=false;orbit.minZoom=.25;orbit.maxZoom=30
  orbit.mouseButtons.LEFT=undefined;orbit.mouseButtons.RIGHT=undefined;orbit.mouseButtons.MIDDLE=THREE.MOUSE.ROTATE
  const savedCamera=get().camera
  if(savedCamera){camera.position.fromArray(savedCamera.position);camera.up.fromArray(savedCamera.up);orbit.target.fromArray(savedCamera.target);camera.zoom=savedCamera.zoom;camera.updateProjectionMatrix();camera.lookAt(orbit.target);orbit.update()}
  let navigationDirection=camera.getWorldDirection(new THREE.Vector3())
  const rememberCamera=()=>{const direction=camera.getWorldDirection(new THREE.Vector3()),rotated=direction.dot(navigationDirection)<1-1e-8;navigationDirection=direction;get().cameraChanged?.({position:camera.position.toArray(),up:camera.up.toArray(),target:orbit.target.toArray(),zoom:camera.zoom},rotated)}
  const gizmo=new TransformControls(camera,canvas),target=new THREE.Object3D(),helper=gizmo.getHelper()
  scene.add(target,helper);gizmo.attach(target);gizmo.enabled=false;helper.visible=false
  const root=new THREE.Group(),markers=new THREE.Group(),transient=new THREE.Group(),grid=new THREE.GridHelper(2,20,0x71686c,0x38333c)
  grid.rotation.x=Math.PI/2;scene.add(root,markers,transient,grid)
  const boundary=new THREE.Group()
  for(const axis of [0,1,2]){const ps=Array.from({length:97},(_,i)=>{const a=i*Math.PI*2/96;return axis===0?new THREE.Vector3(Math.cos(a),Math.sin(a),0):axis===1?new THREE.Vector3(Math.cos(a),0,Math.sin(a)):new THREE.Vector3(0,Math.cos(a),Math.sin(a))})
    boundary.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps),new THREE.LineBasicMaterial({color:0x998875,transparent:true,opacity:.22}))) }
  scene.add(boundary)
  const raycaster=new THREE.Raycaster();raycaster.params.Line={threshold:.015}
  const objects=new Map<string,THREE.Group>(),bodies=new Map<string,string>();let currentDoc:SigilDoc|undefined,currentVersion='',frame=0,disposed=false,lastView=savedCamera?get().viewTick:-1,lastPlane=savedCamera?JSON.stringify(currentWorkPlane(get().doc)):'',transforming=false
  let transformBase:SpatialObject|undefined
  let hovered=false,lastPointer={clientX:0,clientY:0}
  type ModalTransform={mode:SpatialTransform;axis?:'X'|'Y'|'Z';number:string;objects:SpatialObject[];pivot:V3;plane:Params;start:typeof lastPointer;point?:V3;valid:boolean}
  let modal:ModalTransform|undefined
  const operation=document.createElement('span');operation.className='spatial-canvas-operation';operation.setAttribute('role','status');host.append(operation)
  const marquee=document.createElement('div');marquee.className='spatial-marquee';marquee.hidden=true;host.append(marquee)
  let start:{point:V3;x:number;y:number;id:number}|undefined;const touches=new Set<number>()
  const request=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera);canvas.dataset.camera=JSON.stringify([camera.position.toArray(),orbit.target.toArray(),camera.zoom])})}
  const disposeObject=(o:THREE.Object3D)=>o.traverse(o=>{const mesh=o as THREE.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material){const ms=Array.isArray(mesh.material)?mesh.material:[mesh.material];ms.forEach(m=>m.dispose())}})
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.left=-1.4*w/h;camera.right=1.4*w/h;camera.top=1.4;camera.bottom=-1.4;camera.updateProjectionMatrix();request()}
  const observer=new ResizeObserver(resize);observer.observe(host)
  const group=(id:string)=>{let g=objects.get(id);if(!g){g=new THREE.Group();g.userData.id=id;objects.set(id,g);root.add(g)}return g}
  const line=(g:THREE.Group,ps:V3[],guide=false,color?:string,opacity?:number)=>{
    const mat=new THREE.LineBasicMaterial({color:color??(guide?0x73949b:0xddbca1),transparent:true,opacity:opacity??(guide?.35:.9)})
    mat.userData.baseColor=mat.color.clone()
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ps.map(to3)),mat))
  }
  const clearDraft=()=>{marquee.hidden=true;if(transient.children.length){disposeObject(transient);transient.clear();request()}}
  const onViewPlane=(event:Pick<PointerEvent,'clientX'|'clientY'>)=>{
    raycaster.setFromCamera(screen(event),camera)
    return raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),orbit.target),new THREE.Vector3())
  }
  const fitObjects=(selected=false)=>{
    const box=new THREE.Box3()
    for(const [id,o]of objects)if(o.visible&&(!selected||get().selected.includes(id)))box.expandByObject(o)
    if(box.isEmpty())box.set(new THREE.Vector3(-1,-1,-1),new THREE.Vector3(1,1,1))
    const center=box.getCenter(new THREE.Vector3()),direction=camera.position.clone().sub(orbit.target).normalize()
    orbit.target.copy(center);camera.position.copy(center).addScaledVector(direction,3);camera.lookAt(center);camera.updateMatrixWorld()
    const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1)
    let w=.03,h=.03
    for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){
      const p=new THREE.Vector3(x,y,z).sub(center);w=Math.max(w,Math.abs(p.dot(right)));h=Math.max(h,Math.abs(p.dot(up)))
    }
    camera.zoom=Math.max(.25,Math.min(30,Math.min((camera.right-camera.left)/(2*w*1.15),(camera.top-camera.bottom)/(2*h*1.15))))
    camera.updateProjectionMatrix();orbit.update();rememberCamera();request()
  }
  const update=(props:SpatialCanvasProps)=>{
    if(modal&&(!props.editable||modal.objects.map(o=>o.id).sort().join('|')!==[...props.selected].sort().join('|')))finishModal(true)
    if(currentDoc!==props.doc||currentVersion!==props.version) {
      const resolved=resolveSpatial(props.doc).objects,alive=new Set(resolved.map(o=>o.id))
      for(const [id,g]of objects)if(!alive.has(id)){disposeObject(g);root.remove(g);objects.delete(id);bodies.delete(id)}
      for(const object of resolved) {
        const signature=JSON.stringify([object.kind,object.p,object.solid,object.guide,object.paint,object.kind==='planar'||object.kind==='reference'?props.version:''])
        if(bodies.get(object.id)===signature)continue
        const old=objects.get(object.id);if(old){disposeObject(old);root.remove(old);objects.delete(object.id)}
        const single={...props.doc,paint:undefined,spatial:{...props.doc.spatial,objects:[{...object,bind:undefined,frame:undefined}]}}
        const drawing=spatialDrawing(single,props.lookup)
        for(const p of drawing.paths){const g=group(p.ids[0]);if(p.points.length===1){const dot=new THREE.Mesh(new THREE.SphereGeometry(.008,8,6),new THREE.MeshBasicMaterial({color:0xddbca1}));dot.position.copy(to3(p.points[0]));g.add(dot)}else line(g,p.points,p.guide,p.color,p.opacity)}
        for(const s of drawing.spheres) {
        const g=group(s.ids[0]),sphere=new THREE.Mesh(new THREE.SphereGeometry(s.r,24,16),new THREE.MeshBasicMaterial({color:s.color??0xa9cbbb,transparent:true,opacity:s.opacity??.035,depthWrite:false,side:THREE.DoubleSide}))
        sphere.material.userData.baseColor=sphere.material.color.clone();sphere.userData.pickSurface=true;sphere.position.copy(to3(s.c));g.add(sphere)
        for(const axis of [0,1,2])line(g,Array.from({length:65},(_,i)=>{const a=i*Math.PI*2/64;return v3(s.c.x+(axis===2?0:s.r*Math.cos(a)),s.c.y+(axis===1?0:s.r*Math.sin(a)),s.c.z+(axis===0?0:axis===1?s.r*Math.sin(a):s.r*Math.cos(a)))}))
        }
        bodies.set(object.id,signature)
      }
      currentDoc=props.doc;currentVersion=props.version
    }
    for(const [id,g] of objects) {
      g.visible=!props.hidden.has(id)
      const active=props.selected.includes(id)||props.highlight.some(h=>h===id||h.startsWith(`${id}/`))
      g.traverse(o=>{const mesh=o as THREE.Mesh;if(!mesh.material)return;const mat=mesh.material as THREE.LineBasicMaterial
        if(mat.color){if(active)mat.color.set(0xf3d180);else if(mat.userData.baseColor)mat.color.copy(mat.userData.baseColor);else mat.color.set(0xbcaaa1)}
        mat.clippingPlanes=props.clip===undefined?[]:[new THREE.Plane(new THREE.Vector3(0,0,-1),props.clip)]
      })
    }
    for(const o of markers.children)disposeObject(o);markers.clear()
    for(const f of props.analysis?.fusions??[])for(const p of f.points) {
      if(f.spheres.some(id=>[...props.hidden].some(h=>id===h||id.startsWith(h+'/'))))continue
      if(props.highlight.length&&![...f.spheres,...f.rings??[]].some(id=>props.highlight.some(h=>id===h||id.startsWith(h+'/'))))continue
      const marker=new THREE.Mesh(new THREE.SphereGeometry(.012,8,6),new THREE.MeshBasicMaterial({color:0x8cdfcf}));marker.position.copy(to3(p));markers.add(marker)
    }
    if(props.highlight.length)for(const f of props.analysis?.fusions??[])if(f.route==='linked'&&f.rings?.some(id=>props.highlight.includes(id)))for(const link of f.links??[])for(const [id,other]of [[link.a,link.b],[link.b,link.a]]){
      const c=props.analysis?.circles?.find(c=>c.id===id),neighbor=props.analysis?.circles?.find(c=>c.id===other)
      if(!c||!neighbor||[...props.hidden].some(h=>id===h||id.startsWith(h+'/')))continue
      const p=link.points.find(p=>Math.abs(dist3(p,c.c)-c.r)<1e-8&&Math.abs(dot3(sub3(p,c.c),c.n))<1e-8&&dist3(p,neighbor.c)<neighbor.r-1e-8)
      if(!p)continue
      const [u,w]=basis3(c.n),delta=sub3(p,c.c),angle=Math.atan2(dot3(delta,w),dot3(delta,u))
      line(markers,Array.from({length:25},(_,i)=>{const a=angle-Math.PI/4+i*Math.PI/48;return add3(c.c,scale3(add3(scale3(u,Math.cos(a)),scale3(w,Math.sin(a))),c.r))}),false,'#f3d180',1)
    }
    const plane=currentWorkPlane(props.doc);grid.position.copy(to3(center3(plane)));grid.quaternion.setFromEuler(new THREE.Euler(plane.rx??0,plane.ry??0,plane.rz??0,'ZYX')).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2))
    grid.visible=props.showGrid;boundary.visible=props.showBoundary
    const dye=props.doc.paint?.bands[0]
    boundary.traverse(o=>{if(o instanceof THREE.Line){o.material.color.set(dye?ELEMENT_COLORS[dye.color]:0x998875);o.material.opacity=dye?.strength??.22}})
    orbit.mouseButtons.LEFT=props.mode==='observe'?THREE.MOUSE.ROTATE:undefined
    orbit.enableRotate=true;orbit.enablePan=true;orbit.enabled=!transforming&&!modal
    orbit.touches.ONE=props.mode==='observe'?THREE.TOUCH.ROTATE:undefined
    gizmo.setMode(props.gizmo);gizmo.setSpace((props.planeLevel??3)<3?'local':'world');gizmo.setTranslationSnap(props.snap?.01:null);gizmo.setRotationSnap((props.planeLevel??3)<3?Math.PI/2:props.snap?Math.PI/12:null)
    const chosen=resolveSpatial(props.doc).objects.find(o=>o.id===props.selected[0])
    const enabled=!modal&&props.editable&&props.mode==='draw'&&props.tool==='select'&&!!chosen&&!chosen.bind&&!props.hidden.has(chosen.id)&&!props.locked.has(chosen.id)&&props.selected.length===1
    gizmo.enabled=enabled;helper.visible=enabled
    if(chosen&&!transforming){target.position.copy(to3(objectCenter(chosen)));target.rotation.set(chosen.kind==='segment'?0:chosen.p.rx??0,chosen.kind==='segment'?0:chosen.p.ry??0,chosen.kind==='segment'?0:chosen.p.rz??0,'ZYX');target.scale.setScalar(1)}
    const planeKey=JSON.stringify(plane)
    if(lastView!==props.viewTick||props.view==='plane'&&lastPlane!==planeKey) {
      lastView=props.viewTick;lastPlane=planeKey;const views:Record<string,THREE.Vector3>={free:new THREE.Vector3(2.5,-2.5,1.8),front:new THREE.Vector3(0,-3,0),back:new THREE.Vector3(0,3,0),left:new THREE.Vector3(-3,0,0),right:new THREE.Vector3(3,0,0),top:new THREE.Vector3(0,0,3),bottom:new THREE.Vector3(0,0,-3)}
      let pos=views[props.view]??to3(rotate3(v3(0,0,3),plane));const origin=props.view==='plane'?to3(center3(plane)):new THREE.Vector3()
      camera.position.copy(pos.add(origin));camera.up.set(0,0,1);if(props.view==='top'||props.view==='bottom')camera.up.set(0,props.view==='top'?1:-1,0);else if(props.view==='plane')camera.up.copy(to3(rotate3(v3(0,1,0),plane)))
      orbit.target.copy(origin);camera.lookAt(origin);camera.zoom=1;camera.updateProjectionMatrix();orbit.update()
      if(props.fitMode&&props.fitMode!=='view')fitObjects(props.fitMode==='selected')
      navigationDirection=camera.getWorldDirection(new THREE.Vector3());rememberCamera()
    }
    request()
  }
  const screen=(event:Pick<PointerEvent,'clientX'|'clientY'>)=>{const r=canvas.getBoundingClientRect();return new THREE.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1)}
  const point=(event:Pick<PointerEvent,'clientX'|'clientY'>,working?:Params):V3|undefined=>{
    raycaster.setFromCamera(screen(event),camera);const props=get(),p=working??currentWorkPlane(props.doc),n=to3(rotate3(v3(0,0,1),p)),plane=new THREE.Plane().setFromNormalAndCoplanarPoint(n,to3(center3(p))),result=raycaster.ray.intersectPlane(plane,new THREE.Vector3())
    if(!result)return
    if(props.snap) {
      const rect=canvas.getBoundingClientRect(),candidates=[...props.analysis?.contacts.filter(c=>c.ids.every(id=>!props.hidden.has(id.split('/')[0]))).map(c=>c.point)??[],...resolveSpatial(props.doc).objects.filter(o=>!props.hidden.has(o.id)).flatMap(o=>o.kind==='segment'?[v3(o.p.ax,o.p.ay,o.p.az),v3(o.p.bx,o.p.by,o.p.bz)]:[center3(o.p)])]
      let best:V3|undefined,distance=18
      for(const c of candidates){if(Math.abs(plane.distanceToPoint(to3(c)))>1e-8)continue;const q=to3(c).project(camera),d=Math.hypot((q.x-screen(event).x)*rect.width/2,(q.y-screen(event).y)*rect.height/2);if(d<distance){best=c;distance=d}}
      if(best)return best
      const local=inverseRotate3(v3(result.x-p.x,result.y-p.y,result.z-p.z),p),snapped=transform3(v3(Math.round(local.x*100)/100,Math.round(local.y*100)/100,0),{...p,scale:1})
      result.set(snapped.x,snapped.y,snapped.z)
    }
    return plain(result)
  }
  const down=(e:PointerEvent)=>{
    canvas.focus({preventScroll:true});lastPointer={clientX:e.clientX,clientY:e.clientY}
    if(modal&&e.button===0){finishModal(false);e.preventDefault();return}
    touches.add(e.pointerId);if(touches.size>1){start=undefined;clearDraft();return}
    const p=get();if(p.mode==='observe'||e.button!==0||gizmo.enabled&&gizmo.axis)return
    if(p.tool!=='select'&&(e.ctrlKey||e.metaKey||e.shiftKey))return
    const q=point(e)??(p.tool==='select'?center3(currentWorkPlane(p.doc)):undefined);if(!q){operation.textContent=t('spatial.edgeOn');return}
    start={point:q,x:e.clientX,y:e.clientY,id:e.pointerId}
  }
  const move=(e:PointerEvent)=>{
    if(e.target===canvas||hovered)lastPointer={clientX:e.clientX,clientY:e.clientY}
    if(modal){applyModal(e);return}
    const s=start,p=get();if(!s||s.id!==e.pointerId||p.mode!=='draw'||transforming)return
    if(p.tool==='select'){
      const rect=canvas.getBoundingClientRect();marquee.hidden=Math.hypot(e.clientX-s.x,e.clientY-s.y)<=8
      Object.assign(marquee.style,{left:Math.min(s.x,e.clientX)-rect.left+'px',top:Math.min(s.y,e.clientY)-rect.top+'px',width:Math.abs(e.clientX-s.x)+'px',height:Math.abs(e.clientY-s.y)+'px'});return
    }
    const q=point(e);if(!q)return;clearDraft()
    const origin=to3(s.point),r=Math.max(.01,origin.distanceTo(to3(q))),plane=currentWorkPlane(p.doc)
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
      if(Math.hypot(e.clientX-s.x,e.clientY-s.y)>8){
        const rect=canvas.getBoundingClientRect(),minX=Math.min(s.x,e.clientX),maxX=Math.max(s.x,e.clientX),minY=Math.min(s.y,e.clientY),maxY=Math.max(s.y,e.clientY),ids:string[]=[]
        // Window selection uses the full projected bounds, including referenced drawings.
        root.updateMatrixWorld(true)
        for(const [id,g]of objects)if(g.visible&&!p.locked.has(id)){
          const box=new THREE.Box3().setFromObject(g);if(box.isEmpty())continue
          const points:THREE.Vector3[]=[]
          for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z])points.push(new THREE.Vector3(x,y,z).project(camera))
          if(points.every(q=>q.z>=-1&&q.z<=1&&rect.left+(q.x+1)*rect.width/2>=minX&&rect.left+(q.x+1)*rect.width/2<=maxX&&rect.top+(1-q.y)*rect.height/2>=minY&&rect.top+(1-q.y)*rect.height/2<=maxY))ids.push(id)
        }
        p.selectMany(ids,e.shiftKey||e.ctrlKey||e.metaKey);return
      }
      raycaster.setFromCamera(screen(e),camera);raycaster.params.Line={threshold:.02/camera.zoom}
      const hits=raycaster.intersectObjects(root.children,true).filter(hit=>p.clip===undefined||hit.point.z<=p.clip).sort((a,b)=>Number(!!a.object.userData.pickSurface)-Number(!!b.object.userData.pickSurface)||a.distance-b.distance);let id:string|undefined
      for(const hit of hits){let o:THREE.Object3D|null=hit.object;while(o&&!o.userData.id)o=o.parent;if(o&&o.visible&&!p.hidden.has(o.userData.id)&&!p.locked.has(o.userData.id)){id=o.userData.id;break}}
      p.select(id,e.shiftKey||e.ctrlKey||e.metaKey);return
    }
    const q=point(e);if(q)p.draw(s.point,q)
  }
  const cancel=(e:PointerEvent)=>{touches.delete(e.pointerId);start=undefined;clearDraft();if(modal)finishModal(true);else if(transforming){gizmo.reset();gizmo.dragging=false}}
  const wheel=(e:WheelEvent)=>{
    const gesture=wheelGesture(e,host.clientHeight);e.preventDefault();e.stopImmediatePropagation()
    const before=onViewPlane(e)
    camera.zoom=Math.max(.25,Math.min(30,camera.zoom*Math.exp(-gesture.delta*.001)));camera.updateProjectionMatrix()
    const after=onViewPlane(e);if(before&&after){const shift=before.sub(after);camera.position.add(shift);orbit.target.add(shift)}

    orbit.update();rememberCamera();request()
  }
  const finishModal=(cancel:boolean)=>{
    if(!modal||!cancel&&!modal.valid)return
    modal=undefined;delete canvas.dataset.transforming;operation.textContent='';orbit.enabled=true;get().endTransform(cancel);request()
  }
  const applyModal=(event?:PointerEvent)=>{
    const m=modal;if(!m)return
    if(m.mode==='scale'&&m.axis&&m.objects.some(o=>o.kind!=='point'&&o.kind!=='segment')){m.valid=false;operation.textContent=t('spatial.scale.axes');return}
    const dx=(lastPointer.clientX-m.start.clientX),dy=(lastPointer.clientY-m.start.clientY),precise=event?.shiftKey ? .1 : 1
    const axis=m.axis?m.axis==='X'?v3(1,0,0):m.axis==='Y'?v3(0,1,0):v3(0,0,1):rotate3(v3(m.mode==='translate'?1:0,0,m.mode==='rotate'?1:0),m.plane)
    let value=0,delta:V3|undefined
    if(m.number){value=Number(m.number);if(!Number.isFinite(value)||m.number==='-'||m.number==='+'){m.valid=false;operation.textContent=t('spatial.number.invalid');return};if(m.mode==='rotate')value=value*Math.PI/180}
    else if(m.mode==='translate'){
      const q=point(lastPointer,m.plane);if(q&&m.point){delta=v3((q.x-m.point.x)*precise,(q.y-m.point.y)*precise,(q.z-m.point.z)*precise);value=delta.x*axis.x+delta.y*axis.y+delta.z*axis.z;if(m.axis)delta=undefined}
    }else if(m.mode==='rotate'){
      value=(dx-dy)*.012*precise;const step=(get().planeLevel??3)<3?Math.PI/2:get().snap?Math.PI/12:0;if(step)value=Math.round(value/step)*step
    }else value=Math.exp((dx-dy)*.005*precise)
    if(m.mode==='scale'&&!(value>0)){m.valid=false;operation.textContent=t('spatial.number.invalid');return}
    const changes=spatialTransformChanges(m.objects,m.mode,value,axis,m.pivot,delta,m.mode==='scale'&&!!m.axis),p=get()
    if(p.transformMany)m.valid=p.transformMany(changes);else {for(const change of changes)p.transform(change.id,change.p);m.valid=true}
    operation.textContent=t('spatial.'+m.mode)+' '+(m.axis??'')+' '+(m.number||((m.mode==='rotate'?value*180/Math.PI:value).toFixed(3)))+' · '+t('spatial.transform.confirm')
    request()
  }
  const beginModal=(mode:SpatialTransform)=>{
    const p=get();if(!p.editable||modal||transforming)return
    const selected=resolveSpatial(p.doc).objects.filter(o=>p.selected.includes(o.id)&&!o.bind)
    if(!selected.length||selected.length!==p.selected.length)return
    const plane=currentWorkPlane(p.doc),pivot=v3(...['x','y','z'].map(k=>selected.reduce((n,o)=>n+objectCenter(o)[k as keyof V3],0)/selected.length) as [number,number,number])
    modal={mode,valid:true,number:'',objects:selected,pivot,plane,start:{...lastPointer},point:point(lastPointer,plane)}
    canvas.dataset.transforming='true'
    start=undefined;gizmo.enabled=false;helper.visible=false;orbit.enabled=false;p.beginTransform();applyModal()
  }
  const key=(e:KeyboardEvent)=>{
    if((e.target as HTMLElement)?.matches('input,textarea,select,[contenteditable]')||(!modal&&!transforming&&!hovered&&document.activeElement!==canvas))return
    const k=e.key.toLowerCase()
    if(start&&k==='escape'){start=undefined;clearDraft();e.preventDefault();e.stopImmediatePropagation();return}
    if(transforming&&!modal&&k==='escape'){e.preventDefault();e.stopImmediatePropagation();gizmo.reset();gizmo.dragging=false;return}
    if(modal){
      if(k==='escape'){finishModal(true)}
      else if(k==='enter'){if(modal.number&&(!Number.isFinite(Number(modal.number))||modal.mode==='scale'&&Number(modal.number)<=0))return;finishModal(false)}
      else if(['x','y','z'].includes(k)){const axis=k.toUpperCase() as 'X'|'Y'|'Z';modal.axis=modal.axis===axis?undefined:axis;applyModal()}
      else if(k==='backspace'){modal.number=modal.number.slice(0,-1);applyModal()}
      else if(/^[0-9.e+-]$/.test(k)){modal.number+=k;applyModal()}
      else if(['g','r','s'].includes(k)){modal.mode=k==='g'?'translate':k==='r'?'rotate':'scale';modal.number='';applyModal()}
      e.preventDefault();e.stopImmediatePropagation();return
    }
    const views:Record<string,SpatialView>={Numpad1:e.ctrlKey?'back':'front',Numpad3:e.ctrlKey?'left':'right',Numpad7:e.ctrlKey?'bottom':'top'}
    if(views[e.code]){e.preventDefault();e.stopImmediatePropagation();get().navigate?.(views[e.code]);return}
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(['g','r','s'].includes(k)){e.preventDefault();e.stopImmediatePropagation();beginModal(k==='g'?'translate':k==='r'?'rotate':'scale');return}
    if(k==='home'||e.code==='NumpadDecimal'||k==='f'){e.preventDefault();e.stopImmediatePropagation();fitObjects(k!=='home');return}

  }
  const navStart=(e:PointerEvent)=>{
    if(e.pointerType==='touch'&&touches.size&&!touches.has(e.pointerId)){if(modal)finishModal(true);else if(transforming){gizmo.reset();gizmo.dragging=false}}
    if(e.button===2&&(modal||transforming)){e.preventDefault();e.stopImmediatePropagation();if(modal)finishModal(true);else{gizmo.reset();gizmo.dragging=false}return}
    if(e.button===1){start=undefined;clearDraft();orbit.mouseButtons.MIDDLE=e.ctrlKey||e.metaKey?THREE.MOUSE.DOLLY:THREE.MOUSE.ROTATE}
  }
  const enter=()=>{hovered=true},leave=()=>{hovered=false},context=(e:Event)=>e.preventDefault()
  const objectChange=()=>{const p=get(),o=transformBase;if(!o||!transforming)return
    const center=target.position.clone()
    if(o.kind==='segment'){
      const pivot=objectCenter(o),factor=gizmo.axis==='Y'?target.scale.y:gizmo.axis==='Z'?target.scale.z:target.scale.x,q=target.quaternion.clone().normalize(),axis=plain(new THREE.Vector3(q.x,q.y,q.z).normalize()),value=p.gizmo==='rotate'?2*Math.acos(Math.max(-1,Math.min(1,q.w))):p.gizmo==='scale'?factor:0
      const delta=p.gizmo==='translate'?plain(center.sub(to3(pivot))):undefined,changes=spatialTransformChanges([o],p.gizmo,value,axis,pivot,delta)
      if(p.transformMany)p.transformMany(changes);else for(const c of changes)p.transform(c.id,c.p);return
    }
    const next:Params={x:center.x,y:center.y,z:center.z,rx:target.rotation.x,ry:target.rotation.y,rz:target.rotation.z}
    if(p.gizmo==='scale'){const factor=gizmo.axis==='Y'?target.scale.y:gizmo.axis==='Z'?target.scale.z:target.scale.x;if(o.p.r!==undefined)next.r=o.p.r*factor;if(o.p.scale!==undefined)next.scale=o.p.scale*factor}
    if(p.transformMany)p.transformMany([{id:o.id,p:next}]);else p.transform(o.id,next)
  }
  const dragging=(event:{value:unknown})=>{transforming=!!event.value;canvas.dataset.transforming=String(transforming);orbit.enabled=!transforming;start=undefined;if(transforming){transformBase=resolveSpatial(get().doc).objects.find(o=>o.id===get().selected[0]);get().beginTransform()}else{transformBase=undefined;target.scale.setScalar(1);get().endTransform()}request()}
  const lost=(e:Event)=>{e.preventDefault();start=undefined},restored=()=>{resize();request()}
  orbit.addEventListener('change',request);orbit.addEventListener('start',()=>{canvas.dataset.navigating='true'});orbit.addEventListener('end',()=>{delete canvas.dataset.navigating;rememberCamera()});gizmo.addEventListener('change',request);gizmo.addEventListener('objectChange',objectChange);gizmo.addEventListener('dragging-changed',dragging)
  window.addEventListener('keydown',key,true);canvas.addEventListener('pointerdown',navStart,true);canvas.addEventListener('pointerenter',enter);canvas.addEventListener('pointerleave',leave);canvas.addEventListener('contextmenu',context)
  canvas.addEventListener('pointerdown',down);document.addEventListener('pointermove',move,true);document.addEventListener('pointerup',up,true);document.addEventListener('pointercancel',cancel,true)
  canvas.addEventListener('wheel',wheel,{passive:false,capture:true});canvas.addEventListener('webglcontextlost',lost);canvas.addEventListener('webglcontextrestored',restored)
  resize()
  return {update,dispose(){if(modal)finishModal(true);operation.remove();marquee.remove();window.removeEventListener('keydown',key,true);canvas.removeEventListener('pointerdown',navStart,true);canvas.removeEventListener('pointerenter',enter);canvas.removeEventListener('pointerleave',leave);canvas.removeEventListener('contextmenu',context);disposed=true;cancelAnimationFrame(frame);observer.disconnect();orbit.dispose();gizmo.dispose()
    document.removeEventListener('pointermove',move,true);document.removeEventListener('pointerup',up,true);document.removeEventListener('pointercancel',cancel,true);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('wheel',wheel,true)
    canvas.removeEventListener('webglcontextlost',lost);canvas.removeEventListener('webglcontextrestored',restored);disposeObject(scene);renderer.dispose();canvas.remove()}}
}
