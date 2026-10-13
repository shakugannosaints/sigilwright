import { spatialCapabilities, spatialEditPermission, spatialPermissionIssues } from '../../core/spatial/permissions'
import { R } from '../../core/registry'
import { Help, Tip, TipBody } from '../kit/Tip'
import { useEffect, useLayoutEffect, useMemo, useState,useRef } from 'react'
import { t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useUI } from '../store'
import { useStudio, isDirty } from '../studio/studioStore'
import { usePreview } from '../studio/usePreview'
import { useEconomicPreview } from '../studio/useEconomicPreview'
import { completeDesignSolve } from '../../core/economy/game'
import { solvedProduction, designRates } from '../studio/metrics'
import { saveCurrent, switchStudioDimension } from '../studio/Studio'
import { addSpatial, currentWorkPlane, deleteSpatial, deriveSpatial, resolveSpatial, updateSpatial } from '../../core/spatial/ops'
import { center3, dist3, localPose, rotate3, v3 } from '../../core/spatial/math'
import { SOLID_ELEMENTS } from '../../core/spatial/solids'
import type { SpatialConstruct, SpatialKind, SpatialObject, SpatialSigilDoc, V3 } from '../../core/spatial/types'
import type { Params, SigilDoc } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { fmt, fmtLoad, fmtPct } from '../../core/math/format'
import { spatialTransformChanges } from './spatialTransforms'
import { SpatialCanvas, type SpatialView } from './SpatialCanvas'
import { downloadRetiredBackup } from '../../core/save/retiredBackup'
import { validDimensionReferences, validSpatialBody } from '../../core/spatial/validate'
import './spatial.css'

const toolResearch=(stage:number)=>`r.dimension.${stage===6?'compound':stage===4?'solids':stage===2?'spheres':'entry'}`
const toolStage=(kind:string)=>kind==='sphere'||kind==='circle'?2:kind==='solid'?4:kind==='reference'?6:1
const angles=new Set(['rx','ry','rz'])
const degrees=(x:number)=>x*180/Math.PI
const radians=(x:number)=>x*Math.PI/180
/** Keep partial decimal input local; geometry changes only when the field commits. */
function SpatialNumber({label,value,step,disabled,onValue}:{label:string;value:number;step:number;disabled?:boolean;onValue:(value:number)=>void}) {
  const text=value.toString(),[draft,setDraft]=useState(text),[focused,setFocused]=useState(false)
  const pending=useRef(text)
  useLayoutEffect(()=>{if(!focused){pending.current=text;setDraft(text)}},[text,focused])
  const edit=(s:string)=>{pending.current=s;setDraft(s)}
  return <input type="text" inputMode="decimal" aria-label={label} value={draft} disabled={disabled} onFocus={()=>setFocused(true)} onChange={e=>edit(e.target.value)}
    onBlur={()=>{const s=pending.current,n=Number(s);if(s.trim()&&Number.isFinite(n)&&n!==value)onValue(n);setFocused(false)}}
    onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}else if(e.key==='Escape'){edit(text);e.currentTarget.blur()}else if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const n=Number(draft);if(Number.isFinite(n))edit(String(Number((n+(e.key==='ArrowUp'?step:-step)).toPrecision(15))))}}}/>
}
export function SpatialStudio() {
  useLocale();useGameChange(true)
  const st=useStudio(),doc=st.doc as SpatialSigilDoc,nf=useUI(s=>s.settings.numberFormat),level=game.ctx().dimension?.level??0
  const [mode,setMode]=useState<'draw'|'observe'>(st.spatialEditor?.mode??'draw'),[tool,setTool]=useState(st.spatialEditor?.tool??'select'),[solid,setSolid]=useState<keyof typeof SOLID_ELEMENTS>(st.spatialEditor?.solid??'tetrahedron')
  const [gizmo,setGizmo]=useState<'translate'|'rotate'|'scale'>(st.spatialEditor?.gizmo??'translate'),[view,setView]=useState<SpatialView>(st.spatialEditor?.view??'free'),[viewTick,setViewTick]=useState(0)
  const [panel,setPanel]=useState<'tools'|'objects'|'analysis'>(st.spatialEditor?.panel??'tools'),[hidden,setHidden]=useState<Set<string>>(new Set(st.spatialEditor?.hidden)),[solo,setSolo]=useState<string|undefined>(st.spatialEditor?.solo),[clip,setClip]=useState<number|undefined>(st.spatialEditor?.clip)
  const [editing,setEditing]=useState(false),[fitMode,setFitMode]=useState<'view'|'all'|'selected'>('view')
  const transformSession=useRef<{base:SpatialSigilDoc;latest:SigilDoc;id?:string}>(undefined)
  const [highlight,setHighlight]=useState<string[]>([]),[error,setError]=useState(''),[command,setCommand]=useState('')
  const loadedEpoch=useRef(st.canvasEpoch),skipProfile=useRef(false)
  useLayoutEffect(()=>{if(loadedEpoch.current===st.canvasEpoch)return;loadedEpoch.current=st.canvasEpoch;skipProfile.current=true;const p=st.spatialEditor;setMode(p?.mode??'draw');setTool(p?.tool??'select');setSolid(p?.solid??'tetrahedron');setGizmo(p?.gizmo??'translate');setView(p?.view??'free');setPanel(p?.panel??'tools');setHidden(new Set(p?.hidden));setSolo(p?.solo);setClip(p?.clip);setHighlight([]);setError('');setViewTick(n=>n+1)},[st.canvasEpoch])
  useEffect(()=>{if(skipProfile.current){skipProfile.current=false;return}const current=useStudio.getState();if(current.doc.dimension!==3)return;const next={...current.spatialEditor,mode,tool,solid,gizmo,view,panel,hidden:[...hidden],solo,clip};if(JSON.stringify(next)!==JSON.stringify(current.spatialEditor))current.set({spatialEditor:next})},[mode,tool,solid,gizmo,view,panel,hidden,solo,clip])
  const cap=spatialCapabilities(game.ctx()),plane=currentWorkPlane(doc),permissionIssues=spatialPermissionIssues(doc,cap)
  const enabled=st.solveEnabled&&level>0&&!editing,result=usePreview(doc,st.designId,undefined,enabled),analysis=result.analysis
  const economic=useEconomicPreview(game,doc,st.designId,enabled,false,true),context=game.geometryContextKey(),version=game.designsKey()
  const ready=enabled&&!result.pending&&!economic.pending&&!economic.error&&analysis.spatial?.complete===true&&economic.economy?.spatialComplete!==false
  const displayedFusions=economic.economy?.spatialFusions??analysis.spatial?.fusions??[]
  const canvasAnalysis=useMemo(()=>result.pending||!analysis.spatial?undefined:{...analysis.spatial,fusions:displayedFusions.map(f=>({...f,value:0}))},[result.pending,analysis.spatial,economic.economy?.spatialFusions])
  useEffect(()=>{
    const cur=useStudio.getState();if(cur.doc!==doc)return
    if(cur.solveReady!==ready)useStudio.setState({solveReady:ready})
    if(ready&&st.designId&&completeDesignSolve(game,st.designId,doc,analysis,context,version,solvedProduction(analysis,economic)))saveNow()
  },[doc,st.designId,ready,analysis,economic.economy,context,version])
  useEffect(()=>{if(enabled&&!result.pending&&analysis.spatial?.complete)game.notice(analysis)},[enabled,result.pending,analysis])
  const selected=useMemo(()=>resolveSpatial(doc).objects.find(o=>o.id===st.selection[0]),[doc,st.selection])
  const selectedEditable=!!selected&&level>=toolStage(selected.kind)&&level>0&&!permissionIssues.has(selected.id)
  const propertyValues=selected?.frame?.local??selected?.p
  const properties=selected?propertyKeys(selected):[]
  const choose=(id?:string,extend=false)=>{st.select(id?extend?[...new Set([...st.selection,id])]:[id]:[]);setHighlight([])}
  const apply=(next:SpatialSigilDoc,selection?:string[])=>{
    if(level===0){setError(t('spatial.issue.locked'));return}
    const missing=spatialEditPermission(doc,next,cap);if(missing){setError(t('spatial.permission',{research:t(R.research.get(missing)?.nameKey??missing)}));return}
    if(!validDimensionReferences(next,did=>game.state.designs[`d${did}`]?.doc,st.designId?Number(st.designId.slice(1)):undefined)){setError(t('spatial.issue.reference'));return}
    st.commit(next,selection);setError('')
  }
  const place=(a:V3,b:V3)=>{
    if(level<toolStage(tool)||level===0||tool==='select')return
    const p:Params={x:a.x,y:a.y,z:a.z,rx:plane.rx??0,ry:plane.ry??0,rz:plane.rz??0,r:Math.max(.01,dist3(a,b)||.15)}
    if(tool==='segment')Object.assign(p,{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z})
    const next=addSpatial(doc,tool as SpatialKind,p,{guide:st.guideMode,...(tool==='solid'?{solid}:{})});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const construct=(kind:SpatialConstruct,branch=0)=>{
    const sources=st.selection.map(id=>resolveSpatial(doc).objects.find(o=>o.id===id)).filter(Boolean) as SpatialObject[]
    let ordered=sources
    if(kind==='spherePlane')ordered=[...sources.filter(o=>o.kind==='sphere'),...sources.filter(o=>o.kind==='plane')]
    const value=deriveSpatial(kind,ordered,branch);if(!value){setError(t('spatial.construct.invalid'));return}
    const next=addSpatial(doc,value.kind,value.p,{bind:{construct:kind,sources:ordered.map(o=>o.id),branch}});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const addReference=(did:number,spatial=false)=>{
    if(!did||level===0||spatial&&level<6)return
    const next=addSpatial(doc,spatial?'reference':'planar',{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.25,did});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const duplicate=(array=false)=>{
    const resolved=resolveSpatial(doc).objects,selected=resolved.filter(o=>st.selection.includes(o.id));if(!selected.length||selected.some(o=>level<toolStage(o.kind)))return
    let next=doc;const ids:string[]=[],normal=rotate3(v3(0,0,1),plane),delta=rotate3(v3(.05,0,0),plane)
    for(let turn=1;turn<=(array?3:1);turn++) {
      const changes=spatialTransformChanges(selected,array?'rotate':'translate',array?turn*Math.PI/2:.05,array?normal:rotate3(v3(1,0,0),plane),center3(plane),array?undefined:delta),remap=new Map<string,string>()
      for(const o of selected) {
        const raw=doc.spatial.objects.find(s=>s.id===o.id)!,p={...o.p,...changes.find(c=>c.id===o.id)!.p}
        const bind=raw.bind?{...raw.bind,sources:raw.bind.sources.map(id=>remap.get(id)??id)}:undefined
        const source=raw.frame&&(remap.has(raw.frame.plane)?resolveSpatial(next).objects.find(p=>p.id===remap.get(raw.frame!.plane)):resolved.find(p=>p.id===raw.frame!.plane)),frame=raw.frame&&source?{plane:remap.get(raw.frame.plane)??raw.frame.plane,local:localPose(p,source.p)}:undefined
        if(frame&&o.kind==='segment')for(const prefix of ['a','b']){const point=localPose({x:p[prefix+'x'],y:p[prefix+'y'],z:p[prefix+'z']},source!.p);for(const axis of ['x','y','z'])frame.local[prefix+axis]=point[axis]}
        next=addSpatial(next,o.kind,p,{name:o.name,guide:o.guide,solid:o.solid,bind,frame});const id=next.spatial.objects.at(-1)!.id;remap.set(o.id,id);ids.push(id)
      }
    }
    apply(next,ids)
  }
  const changePlane=(p:Params)=>{
    if(doc.spatial.workPlaneId){const source=doc.spatial.objects.find(o=>o.id===doc.spatial.workPlaneId);if(source?.bind){setError(t('spatial.workPlane.bound'));return}apply(updateSpatial(doc,doc.spatial.workPlaneId,p));return}
    apply({...doc,spatial:{...doc.spatial,workPlane:{...plane,...p}}})
  }
  const usePlane=(id:string)=>apply({...doc,spatial:{...doc.spatial,workPlaneId:id}})
  const commandRun=()=>{
    try {
      const [verb,...args]=command.trim().split(/\s+/),p:Params={x:0,y:0,z:0,rx:0,ry:0,rz:0,r:.15}
      for(const arg of args){const [k,s]=arg.split('=');const v=Number(s);if(!k||s===undefined||!Number.isFinite(v))throw new Error(t('spatial.command.invalid'));p[k]=angles.has(k)?radians(v):v}
      const kind=verb as SpatialKind
      if(!['point','plane','segment','circle','sphere','solid','planar','reference'].includes(kind)||level<toolStage(kind))throw new Error(t('spatial.issue.locked'))
      if(kind==='planar'||kind==='reference'){if(!Number.isSafeInteger(p.did)||p.did<1||!game.state.designs[`d${p.did}`])throw new Error(t('spatial.issue.reference'));p.scale=p.scale??.25}
      if(kind==='segment'&&['ax','ay','az','bx','by','bz'].some(k=>!Number.isFinite(p[k])))throw new Error(t('spatial.command.invalid'))
      if(['circle','sphere','solid'].includes(kind)&&!(p.r>0))throw new Error(t('spatial.command.invalid'))
      const next=addSpatial(doc,kind,p,kind==='solid'?{solid}:{});apply(next,[next.spatial.objects.at(-1)!.id]);setCommand('')
    }catch(e){setError(String(e instanceof Error?e.message:e))}
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented)return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveCurrent();return}
      if((e.target as HTMLElement)?.matches('input,textarea,select,[contenteditable]'))return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)useStudio.getState().redoAct();else useStudio.getState().undoAct()}
      if(e.key==='Delete'&&level>0){e.preventDefault();const s=useStudio.getState();apply(deleteSpatial(s.doc as SpatialSigilDoc,s.selection),[])}
      if(e.key==='Escape'){setTool('select');useStudio.getState().select([])}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[level])
  const rates=useMemo(()=>economic.economy?designRates({...analysis,economy:economic.economy},game):undefined,[analysis,economic.economy,context])
  const beginTransform=()=>{const s=useStudio.getState();transformSession.current={base:s.doc as SpatialSigilDoc,latest:s.doc,id:s.designId};s.snapshot();setEditing(true)}
  const transformMany=(changes:{id:string;p:Params}[])=>{
    const s=useStudio.getState(),session=transformSession.current;if(!session||s.doc!==session.latest||s.designId!==session.id)return false
    let next=s.doc as SpatialSigilDoc;for(const c of changes)next=updateSpatial(next,c.id,c.p)
    if(!validSpatialBody(next.spatial)){setError(t('spatial.number.invalid'));return false}
    const missing=spatialEditPermission(session.base,next,cap);if(missing){setError(t('spatial.permission',{research:t(R.research.get(missing)?.nameKey??missing)}));return false}
    s.live(next);session.latest=useStudio.getState().doc;setError('');return true
  }
  const endTransform=(cancel=false)=>{
    const s=useStudio.getState(),session=transformSession.current;transformSession.current=undefined;setEditing(false)
    if(!session||s.doc!==session.latest||s.designId!==session.id)return
    if(cancel)s.live(session.base);s.commit(useStudio.getState().doc)
  }
  const navigate=(v:SpatialView)=>{setFitMode('view');setView(v);setViewTick(n=>n+1)}
  const fit=(mode:'all'|'selected')=>{setFitMode(mode);setViewTick(n=>n+1)}
  const dirty=isDirty(st),canEdit=level>0
  const explanation=(title:string,body:string,research?:string)=><TipBody title={t(title)} body={t(body)} target={{id:'dimension'}} facts={research&&!game.hasResearch(research)?<p>{t('spatial.permission',{research:t(R.research.get(research)?.nameKey??research)})}</p>:null}/>
  return <div className="view spatial-studio">
    <header className="spatial-header">
      <span className="serif">{t('spatial.title')}</span><span className="chip">{t('spatial.dimension3')}</span>
      <select aria-label={t('studio.library')} value={st.designId??''} onChange={e=>useUI.getState().openStudio(e.target.value||undefined)}>
        <option value="">{t('spatial.current')}</option>{game.state.designOrder.map(id=><option key={id} value={id}>{game.state.designs[id].name}</option>)}
      </select>
      <input aria-label={t('spatial.name')} value={st.name} maxLength={64} onChange={e=>st.set({name:e.target.value})}/>
      <button className="btn ghost sm" onClick={()=>useUI.getState().openStudio(undefined)} disabled={!canEdit}>{t('studio.new')}</button>
      <button className="btn ghost sm" onClick={()=>switchStudioDimension(2)}>{t('spatial.switch2')}</button>
      <button className="btn ghost sm" disabled={!st.undo.length} onClick={st.undoAct}>{t('studio.undo')}</button>
      <button className="btn ghost sm" disabled={!st.redo.length} onClick={st.redoAct}>{t('studio.redo')}</button>
      <button className="btn ghost sm" onClick={()=>st.set({solveEnabled:!st.solveEnabled})}>{t(st.solveEnabled?'studio.solve.on':'studio.solve.off')}</button>
      {st.designId&&<button className="btn ghost sm" onClick={()=>useUI.getState().setModal({kind:'share',designId:st.designId!})}>{t('share.title')}</button>}
      <button className="btn primary sm" data-guide="save" disabled={!doc.spatial.objects.length||!!st.designId&&!dirty} onClick={()=>saveCurrent()}>{t('studio.save')}</button>
    </header>
    <div className="spatial-camera-bar">
      <button className={`btn sm ${mode==='draw'?'active':'ghost'}`} onClick={()=>setMode('draw')}>{t('spatial.mode.draw')}</button>
      <button className={`btn sm ${mode==='observe'?'active':'ghost'}`} onClick={()=>setMode('observe')}>{t('spatial.mode.observe')}</button>
      <select aria-label={t('spatial.view')} value={view} onChange={e=>navigate(e.target.value as SpatialView)}>{['free','front','back','left','right','top','bottom','plane'].map(v=><option key={v} value={v}>{t(`spatial.view.${v}`)}</option>)}</select>
      <button className="btn ghost sm" onClick={()=>fit('all')}>{t('studio.fit')}</button>
      <button className="btn ghost sm" disabled={!st.selection.length} onClick={()=>fit('selected')}>{t('spatial.fitSelected')}</button>
      <label><input type="checkbox" checked={st.snap} onChange={e=>st.set({snap:e.target.checked})}/>{t('spatial.snap')}</label>
      <label><input type="checkbox" checked={st.guideMode} disabled={level===0} onChange={e=>st.set({guideMode:e.target.checked})}/>{t('spatial.guide')}</label>
      <label><input type="checkbox" checked={clip!==undefined} onChange={e=>setClip(e.target.checked?0:undefined)}/>{t('spatial.clip')}</label>
      {clip!==undefined&&<input aria-label={t('spatial.clip')} type="range" min="-1" max="1" step=".01" value={clip} onChange={e=>setClip(Number(e.target.value))}/>}
      {result.pending&&<span role="status">{t('spatial.pending')}</span>}
    </div>
    <div className={`spatial-workspace mobile-${panel}`}>
      <aside className="spatial-tools panel">
        <h3>{t('spatial.tools')}</h3>
        <div className="spatial-tool-grid">{['select','point','segment','plane','circle','sphere','solid'].map(k=><Tip key={k} content={explanation(`spatial.kind.${k}`,`spatial.kind.${k}.help`,toolResearch(toolStage(k)))}><button disabled={!canEdit||level<toolStage(k)} className={`btn sm ${tool===k?'active':'ghost'}`} onClick={()=>{setTool(k);setMode('draw')}}>{t(`spatial.kind.${k}`)}</button></Tip>)}</div>
        {tool==='solid'&&<select aria-label={t('spatial.kind.solid')} value={solid} onChange={e=>setSolid(e.target.value as typeof solid)}>{Object.keys(SOLID_ELEMENTS).map(k=><option key={k} value={k}>{t(`spatial.solid.${k}`)} · {t(`res.${SOLID_ELEMENTS[k as typeof solid]}`)}</option>)}</select>}
        <div className="spatial-tool-grid">{['translate','rotate','scale'].map(k=><button key={k} className={`btn sm ${gizmo===k?'active':'ghost'}`} onClick={()=>{setGizmo(k as typeof gizmo);setTool('select');setMode('draw')}}>{t(`spatial.${k}`)}</button>)}</div>
        <h3>{t('spatial.workPlane')} <Help>{t('spatial.workPlane.help')}</Help></h3>
        <div className="spatial-tool-grid">{['XY','XZ','YZ'].map((k,i)=><button className="btn ghost sm" key={k} onClick={()=>apply({...doc,spatial:{...doc.spatial,workPlaneId:undefined,workPlane:{x:0,y:0,z:0,rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,rz:0}}})}>{k}</button>)}</div>
        <select aria-label={t('spatial.workPlane')} value={doc.spatial.workPlaneId??''} onChange={e=>{if(e.target.value)usePlane(e.target.value)}}><option value="">{t('spatial.workPlane.preset')}</option>{resolveSpatial(doc).objects.filter(o=>o.kind==='plane').map(o=><option key={o.id} value={o.id} disabled={permissionIssues.has(o.id)}>{o.name??`#${o.seq}`}</option>)}</select>
        <div className="spatial-properties">{['x','y','z','rx','ry','rz'].map(k=><label key={k}>{k}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?cap.planeLevel===3?15:90:.01} label={`${t('spatial.workPlane')} ${k}`} disabled={!level||!angles.has(k)&&cap.planeLevel<1||angles.has(k)&&cap.planeLevel<3&&!!doc.spatial.workPlaneId} value={angles.has(k)?degrees(plane[k]??0):plane[k]??0} onValue={v=>changePlane({[k]:angles.has(k)?radians(v):v})}/></label>)}</div>
        <h3>{t('spatial.reference')}</h3>
        <select aria-label={t('spatial.reference')} value="" disabled={!canEdit} onChange={e=>addReference(Number(e.target.value),game.state.designs[`d${e.target.value}`]?.doc.dimension===3)}><option value="">{t('spatial.reference.pick')}</option>
          {game.state.designOrder.filter(id=>id!==st.designId&&(level>=6||game.state.designs[id].doc.dimension!==3)).map(id=><option key={id} value={id.slice(1)}>{game.state.designs[id].name}</option>)}</select>
        <h3>{t('spatial.construct')}</h3>
        <div className="spatial-tool-grid">{(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere','planePoints','planeCircle','planeCenter','segmentPoints'] as SpatialConstruct[]).map(k=><Tip key={k} content={explanation(`spatial.construct.${k}`,`spatial.construct.${k}.help`,k==='planePoints'||k==='planeCircle'?'r.dimension.planeConstruct':k==='planeCenter'?'r.dimension.planeOffset':toolResearch(k==='insphere'||k==='circumsphere'?4:2))}><button className="btn ghost sm" disabled={level<(k==='insphere'||k==='circumsphere'?4:2)||!st.selection.length||['planePoints','planeCircle'].includes(k)&&cap.planeLevel<2||k==='planeCenter'&&cap.planeLevel<1} onClick={()=>construct(k,k==='planeCenter'?(Math.abs(rotate3(v3(0,0,1),plane).y)>.9?1:Math.abs(rotate3(v3(0,0,1),plane).x)>.9?2:0):0)}>{t(`spatial.construct.${k}`)}</button></Tip>)}
          <button className="btn ghost sm" disabled={level<2||st.selection.length!==3} onClick={()=>construct('triplePoint',1)}>{t('spatial.construct.otherPoint')}</button>
        </div>
        {selected&&<><h3>{t('spatial.properties')} · #{selected.seq}</h3>
          <label><input type="checkbox" checked={!!selected.guide} disabled={!selectedEditable} onChange={e=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,guide:e.target.checked}:o)}})}/>{t('spatial.guide')}</label>
          <input aria-label={t('spatial.objectName')} value={selected.name??''} placeholder={t(`spatial.kind.${selected.kind}`)} onChange={e=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,name:e.target.value.slice(0,64)}:o)}})}/>
          {selected.kind==='plane'&&<button className="btn sm" disabled={!selectedEditable} onClick={()=>usePlane(selected.id)}>{t('spatial.workPlane.use')}</button>}
          {selected.frame&&<span className="dim">{t('spatial.frame.local')}</span>}
          <div className="spatial-properties">{properties.map(k=><label key={`${selected.id}:${k}`}>{k}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?cap.planeLevel===3?15:90:.01} disabled={!selectedEditable||!!selected.bind} label={`#${selected.seq} ${k}`} value={angles.has(k)?degrees(propertyValues?.[k]??0):propertyValues?.[k]??0} onValue={v=>{if(k!=='r'&&k!=='scale'||v>0)apply(updateSpatial(doc,selected.id,{[k]:angles.has(k)?radians(v):v},!!selected.frame))}}/></label>)}</div>
          {selected.bind&&<p>{t('spatial.bound',{sources:selected.bind.sources.join(', ')})} <button className="btn ghost sm" onClick={()=>apply(updateSpatial(doc,selected.id,selected.p))}>{t('spatial.unbind')}</button></p>}
          <button className="btn ghost sm" onClick={()=>duplicate()} disabled={!selectedEditable}>{t('spatial.duplicate')}</button>
          <button className="btn ghost sm" onClick={()=>duplicate(true)} disabled={level<6}>{t('spatial.array')}</button>
          <button className="btn ghost sm danger" disabled={!canEdit} onClick={()=>apply(deleteSpatial(doc,st.selection),[])}>{t('bp.delete')}</button>
        </>}
        <p className="dim">{t('spatial.toolHelp')}</p>
      </aside>
      <div className="spatial-stage">
        <SpatialCanvas key={st.canvasEpoch} doc={doc} version={version} lookup={id=>game.state.designs[id]?.doc} analysis={canvasAnalysis} selected={st.selection} highlight={highlight} hidden={hidden} solo={solo} mode={mode} tool={canEdit?tool:'select'} solid={solid} gizmo={gizmo} editable={selectedEditable} snap={st.snap} clip={clip} view={view} viewTick={viewTick} planeLevel={cap.planeLevel} fitMode={fitMode} navigate={navigate} fit={fit} camera={st.spatialEditor?.camera} cameraChanged={(camera,rotated)=>{const s=useStudio.getState();if(s.doc.dimension===3){s.set({spatialEditor:{...s.spatialEditor,camera}});if(rotated)setView('free')}}}
          select={choose} draw={place} beginTransform={beginTransform} transform={(id,p)=>{transformMany([{id,p}])}} transformMany={transformMany} endTransform={endTransform}/>
        <form className="spatial-command" onSubmit={e=>{e.preventDefault();commandRun()}}><input aria-label={t('spatial.command')} placeholder="sphere x=0 y=0 z=0 r=0.4" value={command} disabled={!canEdit} onChange={e=>setCommand(e.target.value)}/><button className="btn ghost sm" disabled={!command.trim()||!canEdit}>{t('spatial.run')}</button></form>
        {error&&<div className="spatial-error" role="alert">{error}</div>}
      </div>
      <aside className="spatial-inspector panel">
        <h3>{t('spatial.objects')}</h3>
        <div className="spatial-object-list">{doc.spatial.objects.map(o=><div key={o.id} className={st.selection.includes(o.id)?'selected':''}>
          <button className="spatial-object-pick" onClick={e=>choose(o.id,e.shiftKey)}>#{o.seq} {o.name||t(o.solid?`spatial.solid.${o.solid}`:`spatial.kind.${o.kind}`)}</button>
          <input type="checkbox" aria-label={t('spatial.selectObject',{n:o.seq})} checked={st.selection.includes(o.id)} onChange={e=>st.select(e.target.checked?[...new Set([...st.selection,o.id])]:st.selection.filter(id=>id!==o.id))}/>
          <button className="btn ghost sm" aria-label={t('spatial.visibility')} onClick={()=>setHidden(old=>{const n=new Set(old);if(n.has(o.id))n.delete(o.id);else n.add(o.id);return n})}>{hidden.has(o.id)?'○':'●'}</button>
          <button className="btn ghost sm" onClick={()=>setSolo(solo===o.id?undefined:o.id)}>{t('spatial.solo')}</button>
        </div>)}</div>
        <h3>{t('studio.analysis')}</h3>
        {!st.solveEnabled?<p>{t('studio.solve.off')}</p>:result.pending||economic.pending?<p role="status">{t('spatial.pending')}</p>:<>
          <p className="mono">{t('spatial.load')}: {fmtLoad(analysis.load,analysis.capacity)} · η {fmtPct(analysis.eta)}</p>
          <p>{t('spatial.cores',{n:analysis.spatial?.cores.length??0})} · {t('spatial.symmetry',{n:analysis.spatial?.symmetry??1})}</p>
          <div className="spatial-rates">{ELEMENTS.filter(e=>rates?.[e].gt(0)||(analysis.output[e]??0)>0).map(e=><div key={e}><span style={{color:`var(--${e})`}}>{t(`res.${e}`)}</span><span className="mono">{fmt(rates?.[e]??analysis.output[e],nf,true)}/s</span></div>)}</div>
          {displayedFusions.map((f,i)=><button key={i} className="spatial-fusion" onClick={()=>setHighlight([...f.spheres,...f.rings??[],...f.sources.flatMap(id=>analysis.spatial?.cores.find(c=>c.id===id)?.objectIds??[])])}>
            {t(`res.${f.product}`)} · {t(`spatial.route.${f.route??'geometric'}`)}<small>{t(f.route==='linked'?'spatial.planeAngle':'spatial.angle')} {fmt(f.angle,nf)}{f.route==='linked'?` · ${t('spatial.stability')} ${fmt(f.stability??0,nf)}`:''}</small><small>{f.spheres.join(' + ')}</small>
          </button>)}
          {analysis.spatial?.issues.map((issue,i)=><button className="spatial-issue" key={i} onClick={()=>setHighlight(issue.ids)}>{t(`spatial.issue.${issue.key}`)} {issue.key==='permission'&&issue.detail?t('spatial.permission',{research:t(R.research.get(issue.detail)?.nameKey??issue.detail)}):issue.ids.join(', ')}</button>)}
          {analysis.lines.filter(l=>l.active&&l.phase!=='core').map(l=><button key={l.rule} className="spatial-fusion" onClick={()=>setHighlight(l.highlight)}>{t(`rule.${l.rule}`)} {l.mul?`×${fmt(l.mul,nf)}`:''}</button>)}
          {(!analysis.spatial?.complete||economic.economy?.spatialComplete===false)&&<p role="alert">{t('spatial.incomplete')}</p>}
        </>}
        {game.state.flags['dimension.migrated']===1&&<button className="btn ghost sm" onClick={()=>void downloadRetiredBackup().catch(e=>setError(String(e)))}>{t('spatial.legacyBackup')}</button>}
      </aside>
    </div>
    <nav className="spatial-mobile-tabs">{['tools','objects','analysis'].map(p=><button key={p} className={`btn sm ${panel===p?'active':'ghost'}`} onClick={()=>setPanel(p as typeof panel)}>{t(p==='analysis'?'studio.analysis':`spatial.${p}`)}</button>)}</nav>
  </div>
}
function propertyKeys(o:SpatialObject):string[] {
  if(o.kind==='segment')return ['ax','ay','az','bx','by','bz']
  const keys=['x','y','z'];if(['plane','circle','solid','planar','reference'].includes(o.kind))keys.push('rx','ry','rz')
  if(['sphere','circle','solid'].includes(o.kind))keys.push('r')
  if(['planar','reference'].includes(o.kind))keys.push('scale')
  return keys
}
