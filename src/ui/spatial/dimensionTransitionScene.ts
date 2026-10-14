import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { layoutInscription, INS_BAND } from '../sigil/InscriptionRing'
import { transliterate } from '../../core/sigil/inscription'
import { R } from '../../core/registry'
import { spatialDrawing } from '../../core/spatial/drawing'
import type { SigilDoc } from '../../core/sigil/types'
import type { SpatialEditorState } from '../../core/economy/types'
import { ease } from './dimensionTransitionModel'

export interface ArrivalRect {x:number;y:number;width:number;height:number}
export interface ArrivalView {rect:ArrivalRect;camera?:SpatialEditorState['camera']}
const mix=THREE.MathUtils.lerp
const full=(w:number,h:number):ArrivalRect=>({x:0,y:0,width:w,height:h})
const rectMix=(a:ArrivalRect,b:ArrivalRect,p:number):ArrivalRect=>({x:mix(a.x,b.x,p),y:mix(a.y,b.y,p),width:mix(a.width,b.width,p),height:mix(a.height,b.height,p)})

/** A small, read-only scene. Geometry is built once; the clock moves only the camera and lights. */
export function createDimensionScene(canvas:HTMLCanvasElement,source:{doc:SigilDoc;refs:Record<string,SigilDoc>},
  sourceRect:ArrivalRect,planar:{zoom:number;px:number;py:number}|undefined,lowPower:boolean) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,lowPower?1:1.5))
  renderer.setClearColor(0x000000,1)
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(36,1,.015,150)
  const ortho=new THREE.OrthographicCamera(-1.4,1.4,1.4,-1.4,.01,150)
  const composer=new EffectComposer(renderer),pass=new RenderPass(scene,camera)
  const bloom=new UnrealBloomPass(new THREE.Vector2(1,1),lowPower?.7:1.15,.6,.38)
  const output=new OutputPass()
  composer.addPass(pass);composer.addPass(bloom);composer.addPass(output)
  const materials:THREE.Material[]=[],geometries:THREE.BufferGeometry[]=[]
  const material=<T extends THREE.Material>(m:T)=>{materials.push(m);return m}
  const geometry=<T extends THREE.BufferGeometry>(g:T)=>{geometries.push(g);return g}
  const gold=new THREE.Color('#e8c47a'),blue=new THREE.Color('#75d4e2')
  const body=new THREE.Group();scene.add(body)
  const drawing=spatialDrawing(source.doc,id=>source.refs[id],{points:lowPower?8192:32768,depth:6,circleSegments:lowPower?32:64,nativePlanar:true})
  const positions:number[]=[],colors:number[]=[]
  for(const path of drawing.paths) {
    if(path.guide)continue
    const tint=path.color?new THREE.Color(path.color):gold
    for(let i=1;i<path.points.length;i++)for(const p of [path.points[i-1],path.points[i]]) {
      positions.push(p.x,p.y,p.z);colors.push(tint.r,tint.g,tint.b)
    }
  }
  // The player's own inscription belongs to the drawing, rather than to the film's UI.
  // Its registered vector glyphs use exactly the native ring positions and orientation.
  if(source.doc.ins?.text) {
    const spec=source.doc.ins,layout=layoutInscription(transliterate(spec.text),spec),loader=new SVGLoader(),scale=INS_BAND.h*(spec.size??1)/12
    const glyphs=new Map<string,ReturnType<SVGLoader['parse']>>()
    for(const place of layout.places) {
      if(positions.length/3>(lowPower?8192:32768))break
      const d=place.glyph?R.glyphs.get(place.glyph)?.d:undefined
      if(!d)continue
      let glyph=glyphs.get(d)
      if(!glyph){glyph=loader.parse('<svg xmlns="http://www.w3.org/2000/svg"><path d="'+d+'"/></svg>');glyphs.set(d,glyph)}
      const a=THREE.MathUtils.degToRad(place.rot),c=Math.cos(a),s=Math.sin(a)
      for(const path of glyph.paths)for(const sub of path.subPaths) {
        const points=sub.getPoints(6)
        for(let i=1;i<points.length;i++) {
          if(positions.length/3+2>(lowPower?8192:32768))break
          for(const p of [points[i-1],points[i]]) {
          const x=(p.x-6)*scale,y=(p.y-6)*scale
          positions.push(place.x+c*x-s*y,-(place.y+s*x+c*y),0);colors.push(gold.r,gold.g,gold.b)
          }
        }
      }
    }
  }
  const artGeometry=geometry(new THREE.BufferGeometry())
  artGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  artGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  const artMaterial=material(new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.95,depthWrite:false}))
  body.add(new THREE.LineSegments(artGeometry,artMaterial))
  const ring=(normal:'z'|'y'|'x',r=1,color=gold,opacity=.6)=>{
    const points=Array.from({length:129},(_,i)=>{
      const a=i*Math.PI*2/128,c=Math.cos(a)*r,s=Math.sin(a)*r
      return normal==='z'?new THREE.Vector3(c,s,0):normal==='y'?new THREE.Vector3(c,0,s):new THREE.Vector3(0,c,s)
    })
    const g=geometry(new THREE.BufferGeometry().setFromPoints(points))
    const m=material(new THREE.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}))
    return new THREE.Line(g,m)
  }
  const ward=ring('z');body.add(ward)
  const ticks:number[]=[]
  for(let i=0;i<72;i++){const a=i*Math.PI*2/72;for(const r of [1.018,i%6===0?1.065:1.037])ticks.push(Math.cos(a)*r,Math.sin(a)*r,0)}
  const tickMat=material(new THREE.LineBasicMaterial({color:gold,transparent:true,opacity:.35}))
  body.add(new THREE.LineSegments(geometry(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(ticks,3))),tickMat))
  const surge=material(new THREE.MeshBasicMaterial({color:gold.clone().multiplyScalar(2.3),transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}))
  const portal=new THREE.Mesh(geometry(new THREE.TorusGeometry(1,.008,8,192)),surge);scene.add(portal)
  const corona=new THREE.Mesh(geometry(new THREE.TorusGeometry(1,.032,8,160)),material(new THREE.MeshBasicMaterial({color:0xb48b42,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending})));scene.add(corona)

  const shellMaterial=material(new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.FrontSide,
    uniforms:{strength:{value:0}},vertexShader:`varying vec3 n;varying vec3 eye;void main(){vec4 v=modelViewMatrix*vec4(position,1.0);n=normalize(normalMatrix*normal);eye=-v.xyz;gl_Position=projectionMatrix*v;}`,
    fragmentShader:`uniform float strength;varying vec3 n;varying vec3 eye;void main(){float f=pow(1.0-abs(dot(normalize(n),normalize(eye))),2.7);gl_FragColor=vec4(mix(vec3(.12,.25,.33),vec3(.38,.75,.8),f),strength*(.025+f*.28));}`}))
  const shell=new THREE.Mesh(geometry(new THREE.SphereGeometry(1,lowPower?32:64,32)),shellMaterial);scene.add(shell)
  const boundary=new THREE.Group(),meridians=new THREE.Group();scene.add(boundary,meridians)
  const boundaryLines=['z','y','x'].map(axis=>ring(axis as 'z'|'y'|'x',1,gold,.22));boundary.add(...boundaryLines)
  for(let i=0;i<8;i++){const line=ring('y',1,blue,.27);line.rotation.z=i*Math.PI/8;meridians.add(line)}
  for(const z of [-.75,-.45,.45,.75]){const line=ring('z',Math.sqrt(1-z*z),blue,.18);line.position.z=z;meridians.add(line)}
  const grid=new THREE.GridHelper(2,20,0x71686c,0x38333c);grid.rotation.x=Math.PI/2
  const gridMats=(Array.isArray(grid.material)?grid.material:[grid.material]) as THREE.LineBasicMaterial[]
  materials.push(...gridMats);geometries.push(grid.geometry);scene.add(grid)
  const planeMat=material(new THREE.MeshBasicMaterial({color:0x64c9d8,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}))
  const plane=new THREE.Mesh(geometry(new THREE.CircleGeometry(1,96)),planeMat);scene.add(plane)
  const particlePositions=new Float32Array((lowPower?72:140)*3)
  const particles=new THREE.Points(geometry(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(particlePositions,3))),material(new THREE.PointsMaterial({color:0xd6f1ec,size:.013,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending})));scene.add(particles)
  let width=1,height=1,disposed=false
  const resize=(w:number,h:number)=>{width=Math.max(1,w);height=Math.max(1,h);renderer.setSize(width,height,false);composer.setSize(width,height)}

  const draw=(seconds:number,target:ArrivalView)=>{
    if(disposed)return
    const t=Math.max(0,seconds),reveal=ease(2.75,3.55,t),landing=ease(4.55,5.7,t)
    const rect=t<2.6?rectMix(sourceRect,full(width,height),ease(0,1.15,t)):rectMix(full(width,height),target.rect,landing)
    const w=Math.max(1,rect.width),h=Math.max(1,rect.height)
    camera.aspect=w/h;camera.up.set(0,1,0)
    let activeCamera:THREE.Camera=camera
    const base=Math.max(1,Math.min(sourceRect.width,sourceRect.height)*.42*(planar?.zoom??1))
    if(t<2.6) {
      const charged=ease(0,1.15,t),rush=ease(1.2,2.5,t)
      const fit=mix(base,Math.min(width,height)*.36,charged)
      const distance=mix(4.6,.09,rush*rush)
      const cx=-(planar?.px??0)/base*(1-charged),cy=(planar?.py??0)/base*(1-charged)
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(h/(2*4.6*fit)))
      camera.position.set(cx,cy,distance);camera.lookAt(cx,cy,0)
      body.scale.setScalar(1)
    } else {
      const view=target.camera,goal=new THREE.Vector3(...(view?.position??[2.5,-2.5,1.8]))
      const aim=new THREE.Vector3(...(view?.target??[0,0,0])),dir=goal.clone().sub(aim).normalize()
      const sweep=ease(2.8,4.6,t)
      const direction=new THREE.Vector3(mix(.02,dir.x,sweep),mix(-.28,dir.y,sweep),mix(1,dir.z,sweep)).normalize()
      const distance=mix(4.15,60,ease(4.65,5.2,t)),zoom=view?.zoom??1
      camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(mix(1.23*Math.max(1,h/w),1.4/zoom,landing)/distance))
      camera.up.fromArray(view?.up??[0,0,1]);camera.position.copy(aim).addScaledVector(direction,distance);camera.lookAt(aim)
      if(t>5.2){ortho.left=-1.4*w/h;ortho.right=1.4*w/h;ortho.top=1.4;ortho.bottom=-1.4;ortho.zoom=zoom;ortho.up.fromArray(view?.up??[0,0,1]);ortho.position.copy(goal);ortho.lookAt(aim);ortho.updateProjectionMatrix();activeCamera=ortho}
      body.scale.setScalar(.68)
    }
    camera.updateProjectionMatrix()
    artMaterial.opacity=(.82+ease(0,1.2,t)*.18)*(1-ease(4.75,5.5,t))
    ;(ward.material as THREE.LineBasicMaterial).opacity=.7*(1-ease(4.6,5.5,t))
    tickMat.opacity=.38*(1-ease(4.45,5.3,t))
    artGeometry.setDrawRange(0,Math.floor(positions.length/3*mix(.55,1,ease(0,.7,t))/2)*2)
    surge.opacity=ease(.3,1.2,t)*(1-ease(2.45,3.1,t))*.92
    portal.scale.setScalar(1+Math.sin(t*12)*.008*ease(.6,1.2,t))
    ;(corona.material as THREE.MeshBasicMaterial).opacity=surge.opacity*.22
    corona.rotation.z=t*.15
    shellMaterial.uniforms.strength.value=reveal*(1-landing*.85)
    boundary.visible=t>=2.65
    for(const line of boundaryLines){line.geometry.setDrawRange(0,Math.floor(129*reveal));(line.material as THREE.LineBasicMaterial).opacity=mix(.58,.22,landing)}
    meridians.visible=t>=2.65
    meridians.children.forEach((line,i)=>{const l=line as THREE.Line<THREE.BufferGeometry,THREE.LineBasicMaterial>;l.geometry.setDrawRange(0,Math.floor(129*ease(2.8+i*.035,3.8+i*.035,t)));l.material.opacity=(i<8?.24:.17)*(1-landing)})
    grid.visible=t>=2.65;for(const m of gridMats){m.transparent=true;m.opacity=reveal*mix(.23,1,landing)}
    planeMat.opacity=reveal*(1-ease(4.4,5.3,t))*.025
    const particleMat=particles.material as THREE.PointsMaterial
    particleMat.opacity=ease(.5,1.2,t)*(1-ease(3.1,4,t))*.75
    for(let i=0;i<particlePositions.length/3;i++){
      const a=i*2.399+t*.3,u=(i*.618+t*.42)%1,r=1.2+(1-u)*2.1
      particlePositions[i*3]=Math.cos(a)*r;particlePositions[i*3+1]=Math.sin(a)*r;particlePositions[i*3+2]=t<2.6?(u-.5)*.7:(u-.5)*3.5
    }
    particles.geometry.attributes.position.needsUpdate=true
    bloom.strength=(lowPower?.65:1.05)+(t<2.6?ease(.6,1.9,t)*.6:0)
    pass.camera=activeCamera
    // Map the scene into its canvas rectangle in clip space. Render targets retain
    // one size throughout the shot; interpolating the frame never reallocates them.
    const projection=activeCamera.projectionMatrix.elements,sx=w/width,sy=h/height
    const tx=2*(rect.x+w/2)/width-1,ty=1-2*(rect.y+h/2)/height
    for(let col=0;col<4;col++){const i=col*4;projection[i]=projection[i]*sx+tx*projection[i+3];projection[i+1]=projection[i+1]*sy+ty*projection[i+3]}
    canvas.style.clipPath=`inset(${Math.max(0,rect.y)}px ${Math.max(0,width-rect.x-w)}px ${Math.max(0,height-rect.y-h)}px ${Math.max(0,rect.x)}px)`
    composer.render()
    canvas.dataset.phase=t<1.2?'charge':t<2.8?'cross':t<5?'reveal':'land'
  }
  return {resize,draw,async prepare(target:ArrivalView){await renderer.compileAsync(scene,camera);if(!disposed)draw(0,target)},paths:drawing.paths.length,points:positions.length/3,
    dispose(){if(disposed)return;disposed=true;for(const g of new Set(geometries))g.dispose();for(const m of new Set(materials))m.dispose();bloom.dispose();output.dispose();composer.dispose();renderer.dispose()}}
}
