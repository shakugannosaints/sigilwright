import { DimensionStudioGuide } from './DimensionStudioGuide'
import { spatialCapabilities, spatialEditPermission, spatialPermissionIssues, hasSpatialAbility, spatialAbilityResearch } from '../../core/spatial/permissions'
import { R } from '../../core/registry'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { useDevice } from '../kit/device'
import { useEffect, useLayoutEffect, useMemo, useState,useRef } from 'react'
import { t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useUI } from '../store'
import { useStudio, isDirty } from '../studio/studioStore'
import { usePreview } from '../studio/usePreview'
import { useEconomicPreview } from '../studio/useEconomicPreview'
import { PaintControls, PaintAnalysis } from '../studio/PaintControls'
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
import { useDisplayActive } from '../kit/DisplayActivity'

const toolResearch=(stage:number)=>`r.dimension.${stage===6?'compound':stage===4?'solids':stage===2?'spheres':'entry'}`
const toolStage=(kind:string)=>kind==='sphere'||kind==='circle'?2:kind==='solid'?4:kind==='reference'?6:1
const angles=new Set(['rx','ry','rz'])
const degrees=(x:number)=>x*180/Math.PI
const radians=(x:number)=>x*Math.PI/180
const objectIcon=(kind:string)=>({point:'snap',plane:'plane',sphere:'globe',solid:'cube',planar:'studio',reference:'sub',translate:'move'}[kind]??kind)
function IconButton({label,icon,onClick,disabled,active}:{label:string;icon:string;onClick:()=>void;disabled?:boolean;active?:boolean}) {
  return <button type="button" className={`btn ghost sm spatial-icon-button ${active?'active':''}`} aria-label={label} title={label} disabled={disabled} aria-pressed={active} onClick={onClick}><Icon name={icon}/></button>
}
function SpatialName({value,placeholder,disabled,onValue}:{value:string;placeholder:string;disabled:boolean;onValue:(value:string)=>void}) {
  const [draft,setDraft]=useState(value),cancelled=useRef(false)
  useEffect(()=>setDraft(value),[value])
  return <input aria-label={t('spatial.objectName')} placeholder={placeholder} disabled={disabled} maxLength={64} value={draft} onChange={e=>setDraft(e.target.value)} onBlur={()=>{if(!cancelled.current&&draft!==value)onValue(draft);cancelled.current=false}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}else if(e.key==='Escape'){cancelled.current=true;setDraft(value);e.currentTarget.blur()}}}/>
}
/** Keep partial decimal input local; geometry changes only when the field commits. */
export function SpatialNumber({label,value,step,disabled,onValue}:{label:string;value:number;step:number;disabled?:boolean;onValue:(value:number)=>void}) {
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
  const displayActive=useDisplayActive()
  const st=useStudio(),doc=st.doc as SpatialSigilDoc,nf=useUI(s=>s.settings.numberFormat),level=game.ctx().dimension?.level??0
  const [mode,setMode]=useState<'draw'|'observe'>(st.spatialEditor?.mode??'draw'),[tool,setTool]=useState(st.spatialEditor?.tool??'select'),[solid,setSolid]=useState<keyof typeof SOLID_ELEMENTS>(st.spatialEditor?.solid??'tetrahedron')
  const [gizmo,setGizmo]=useState<'translate'|'rotate'|'scale'>(st.spatialEditor?.gizmo??'translate'),[view,setView]=useState<SpatialView>(st.spatialEditor?.view??'free'),[viewTick,setViewTick]=useState(0)
  const [panel,setPanel]=useState<'tools'|'objects'|'properties'|'analysis'|'canvas'>(st.spatialEditor?.panel??'tools'),[hidden,setHidden]=useState<Set<string>>(new Set(st.spatialEditor?.hidden)),[clip,setClip]=useState<number|undefined>(st.spatialEditor?.clip)
  const [isolated,setIsolated]=useState<Set<string>|undefined>(st.spatialEditor?.isolated?new Set(st.spatialEditor.isolated):st.spatialEditor?.solo?new Set([st.spatialEditor.solo]):undefined),[locked,setLocked]=useState(new Set(st.spatialEditor?.locked))
  const [showGrid,setShowGrid]=useState(st.spatialEditor?.showGrid!==false),[showBoundary,setShowBoundary]=useState(st.spatialEditor?.showBoundary!==false)
  const [query,setQuery]=useState(''),[inspector,setInspector]=useState<'properties'|'analysis'>('properties'),[commandOpen,setCommandOpen]=useState(false),[helpOpen,setHelpOpen]=useState(false)
  const mobile=useDevice(s=>s.mobile),listAnchor=useRef<string>(undefined),root=useRef<HTMLDivElement>(null)
  const [editing,setEditing]=useState(false),[fitMode,setFitMode]=useState<'view'|'all'|'selected'>('view')
  const transformSession=useRef<{base:SpatialSigilDoc;latest:SigilDoc;id?:string}>(undefined)
  const [highlight,setHighlight]=useState<string[]>([]),[error,setError]=useState(''),[command,setCommand]=useState('')
  const loadedEpoch=useRef(st.canvasEpoch),skipProfile=useRef(false)
  useLayoutEffect(()=>{if(loadedEpoch.current===st.canvasEpoch)return;loadedEpoch.current=st.canvasEpoch;skipProfile.current=true;const p=st.spatialEditor;setMode(p?.mode??'draw');setTool(p?.tool??'select');setSolid(p?.solid??'tetrahedron');setGizmo(p?.gizmo??'translate');setView(p?.view??'free');setPanel(p?.panel??'tools');setHidden(new Set(p?.hidden));setIsolated(p?.isolated?new Set(p.isolated):p?.solo?new Set([p.solo]):undefined);setLocked(new Set(p?.locked));setShowGrid(p?.showGrid!==false);setShowBoundary(p?.showBoundary!==false);setClip(p?.clip);setQuery('');setHighlight([]);setError('');setViewTick(n=>n+1)},[st.canvasEpoch])
  useEffect(()=>{if(skipProfile.current){skipProfile.current=false;return}const current=useStudio.getState();if(current.doc.dimension!==3)return;const next={...current.spatialEditor,mode,tool,solid,gizmo,view,panel,hidden:[...hidden],isolated:isolated?[...isolated]:undefined,solo:undefined,locked:[...locked],showGrid,showBoundary,clip};if(JSON.stringify(next)!==JSON.stringify(current.spatialEditor))current.set({spatialEditor:next})},[mode,tool,solid,gizmo,view,panel,hidden,isolated,locked,showGrid,showBoundary,clip])
  const cap=spatialCapabilities(game.ctx()),plane=currentWorkPlane(doc),permissionIssues=spatialPermissionIssues(doc,cap)
  const enabled=st.solveEnabled&&level>0&&!editing&&displayActive,result=usePreview(doc,st.designId,undefined,enabled),analysis=result.analysis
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
  const resolved=useMemo(()=>resolveSpatial(doc).objects,[doc]),selected=resolved.find(o=>o.id===st.selection[0]),selection=resolved.filter(o=>st.selection.includes(o.id))
  const viewHidden=useMemo(()=>new Set(doc.spatial.objects.filter(o=>isolated?!isolated.has(o.id):hidden.has(o.id)).map(o=>o.id)),[doc,hidden,isolated])
  const selectedEditable=selection.length>0&&selection.every(o=>level>0&&!permissionIssues.has(o.id)&&!locked.has(o.id))
  const transformEditable=selectedEditable&&selection.every(o=>!o.bind&&!viewHidden.has(o.id))
  const restricted=selection.find(o=>permissionIssues.has(o.id)),missingResearch=restricted?(permissionIssues.get(restricted.id)??toolResearch(toolStage(restricted.kind))):undefined
  const propertyValues=selected?.frame?.local??selected?.p
  const properties=selected?propertyKeys(selected):[]
  const choose=(id?:string,extend=false)=>{st.select(id?extend?st.selection.includes(id)?st.selection.filter(s=>s!==id):[...st.selection,id]:[id]:extend?st.selection:[]);setHighlight([]);setInspector('properties');if(mobile&&id)setPanel('properties')}
  const objectLabel=(o:SpatialObject)=>o.name||(['planar','reference'].includes(o.kind)?game.state.designs['d'+o.p.did]?.name:undefined)||t(o.solid?`spatial.solid.${o.solid}`:`spatial.kind.${o.kind}`)
  const filtered=doc.spatial.objects.filter(o=>`${o.seq} ${objectLabel(o)} ${t(`spatial.kind.${o.kind}`)}`.toLowerCase().includes(query.trim().toLowerCase()))
  const pickRow=(id:string,range:boolean,toggle:boolean)=>{
    const ids=filtered.map(o=>o.id),from=ids.indexOf(listAnchor.current??''),to=ids.indexOf(id)
    st.select(range&&from>=0?Array.from(new Set([...st.selection,...ids.slice(Math.min(from,to),Math.max(from,to)+1)])):toggle?st.selection.includes(id)?st.selection.filter(s=>s!==id):[...st.selection,id]:[id]);listAnchor.current=id;setHighlight([]);setInspector('properties')
  }
  const toggleHidden=(id:string)=>{const change=(old:Set<string>)=>{const next=new Set(old);if(next.has(id))next.delete(id);else next.add(id);return next};if(isolated)setIsolated(change(isolated));else setHidden(change(hidden))}
  const hideSelected=(others=false)=>{if(!st.selection.length)return;if(others){setHidden(new Set(doc.spatial.objects.filter(o=>!st.selection.includes(o.id)).map(o=>o.id)));setIsolated(undefined)}else if(isolated)setIsolated(new Set([...isolated].filter(id=>!st.selection.includes(id))));else setHidden(new Set([...hidden,...st.selection]))}
  const showAll=()=>{setHidden(new Set());setIsolated(undefined)}
  const isolate=()=>{if(isolated)setIsolated(undefined);else if(st.selection.length)setIsolated(new Set(st.selection))}
  const toggleLock=(ids:string[])=>{const next=new Set(locked),unlock=ids.every(id=>next.has(id));for(const id of ids){if(unlock)next.delete(id);else next.add(id)}setLocked(next)}
  const apply=(next:SpatialSigilDoc,selection?:string[])=>{
    if(level===0){setError(t('spatial.issue.locked'));return}
    if(doc.spatial.objects.some(o=>locked.has(o.id)&&JSON.stringify(o)!==JSON.stringify(next.spatial.objects.find(n=>n.id===o.id)))){setError(t('spatial.editLocked.help'));return}
    const missing=spatialEditPermission(doc,next,cap);if(missing){setError(t('spatial.permission',{research:t(R.research.get(missing)?.nameKey??missing)}));return}
    if(!validDimensionReferences(next,did=>game.state.designs[`d${did}`]?.doc,st.designId?Number(st.designId.slice(1)):undefined)){setError(t('spatial.issue.reference'));return}
    st.commit(next,selection);setError('');if(isolated){const added=next.spatial.objects.filter(o=>!doc.spatial.objects.some(old=>old.id===o.id));if(added.length)setIsolated(new Set([...isolated,...added.map(o=>o.id)]))}
  }
  const place=(a:V3,b:V3)=>{
    if(!hasSpatialAbility(cap,tool==='solid'?'solid.'+solid:tool)||level===0||tool==='select')return
    const p:Params={x:a.x,y:a.y,z:a.z,rx:plane.rx??0,ry:plane.ry??0,rz:plane.rz??0,r:Math.max(.01,dist3(a,b)||.15)}
    if(tool==='segment')Object.assign(p,{ax:a.x,ay:a.y,az:a.z,bx:b.x,by:b.y,bz:b.z})
    const next=addSpatial(doc,tool as SpatialKind,p,{guide:st.guideMode,...(tool==='solid'?{solid}:{})});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const constructSources=(kind:SpatialConstruct)=>kind==='spherePlane'?[...selection.filter(o=>o.kind==='sphere'),...selection.filter(o=>o.kind==='plane')]:selection
  const construct=(kind:SpatialConstruct,branch=0)=>{
    const ordered=constructSources(kind)
    const value=deriveSpatial(kind,ordered,branch);if(!value){setError(t('spatial.construct.invalid'));return}
    const next=addSpatial(doc,value.kind,value.p,{bind:{construct:kind,sources:ordered.map(o=>o.id),branch}});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const addReference=(did:number,spatial=false)=>{
    if(!did||!hasSpatialAbility(cap,spatial?'reference':'planar'))return
    const next=addSpatial(doc,spatial?'reference':'planar',{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:.25,did});apply(next,[next.spatial.objects.at(-1)!.id])
  }
  const duplicate=(array=false)=>{
    if(!selectedEditable||array&&!hasSpatialAbility(cap,'array'))return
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
      if(!['point','plane','segment','circle','sphere','solid','planar','reference'].includes(kind)||!hasSpatialAbility(cap,kind==='solid'?'solid.'+solid:kind))throw new Error(t('spatial.issue.locked'))
      if(kind==='planar'||kind==='reference'){if(!Number.isSafeInteger(p.did)||p.did<1||!game.state.designs[`d${p.did}`])throw new Error(t('spatial.issue.reference'));p.scale=p.scale??.25}
      if(kind==='segment'&&['ax','ay','az','bx','by','bz'].some(k=>!Number.isFinite(p[k])))throw new Error(t('spatial.command.invalid'))
      if(['circle','sphere','solid'].includes(kind)&&!(p.r>0))throw new Error(t('spatial.command.invalid'))
      const next=addSpatial(doc,kind,p,kind==='solid'?{solid}:{});apply(next,[next.spatial.objects.at(-1)!.id]);setCommand('')
    }catch(e){setError(String(e instanceof Error?e.message:e))}
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||useUI.getState().modal||!root.current?.contains(e.target as Node))return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveCurrent();return}
      if((e.target as HTMLElement)?.matches('input,textarea,select,[contenteditable]'))return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)useStudio.getState().redoAct();else useStudio.getState().undoAct()}
      if(e.key==='Delete'&&selectedEditable){e.preventDefault();apply(deleteSpatial(doc,st.selection),[])}
      if(e.key.toLowerCase()==='h'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();if(e.altKey)showAll();else hideSelected(e.shiftKey)}
      if(e.key==='/'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();isolate()}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();st.select(e.shiftKey?[]:filtered.filter(o=>!viewHidden.has(o.id)&&!locked.has(o.id)).map(o=>o.id))}
      if(e.shiftKey&&e.key.toLowerCase()==='d'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();duplicate()}
      if(e.key==='Escape'){setTool('select');st.select([]);setError('');setHelpOpen(false)}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  })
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

  return <div className="view spatial-studio" ref={root}>
    <header className="spatial-header">
      <div className="spatial-brand"><Icon name="studio"/><span className="serif">{t('spatial.title')}</span><span className="chip">{t('spatial.dimension3')}</span></div>
      <select aria-label={t('studio.library')} value={st.designId??''} onChange={e=>useUI.getState().openStudio(e.target.value||undefined)}>
        <option value="">{t('spatial.current')}</option>{game.state.designOrder.map(id=><option key={id} value={id}>{game.state.designs[id].name}</option>)}
      </select>
      <input className="spatial-document-name" aria-label={t('spatial.name')} value={st.name} maxLength={64} onChange={e=>st.set({name:e.target.value})}/>
      <span className="spatial-dirty" title={t(dirty?'spatial.unsaved':'spatial.saved')}>{dirty?'•':''}</span>
      <button className="btn ghost sm spatial-new" onClick={()=>useUI.getState().openStudio(undefined)} disabled={!canEdit}><Icon name="plus"/>{t('studio.new')}</button>
      <button className="btn ghost sm" onClick={()=>switchStudioDimension(2)}>{t('spatial.switch2')}</button>
      <div className="spatial-history">
        <IconButton label={t('studio.undo')+' · Ctrl Z'} icon="undo" disabled={!st.undo.length} onClick={st.undoAct}/>
        <IconButton label={t('studio.redo')+' · Ctrl Shift Z'} icon="redo" disabled={!st.redo.length} onClick={st.redoAct}/>
      </div>
      <button className={'btn ghost sm spatial-solve '+(st.solveEnabled?'active':'')} onClick={()=>st.set({solveEnabled:!st.solveEnabled})}>{t(st.solveEnabled?'studio.solve.on':'studio.solve.off')}</button>
      {st.designId&&<button className="btn ghost sm" onClick={()=>useUI.getState().setView('world')}>{t('world.deploy')}</button>}
       {st.designId&&<IconButton label={t('share.title')} icon="share" onClick={()=>useUI.getState().setModal({kind:'share',designId:st.designId!})}/>}
      <button className="btn primary sm" data-guide="save" disabled={!doc.spatial.objects.length||!!st.designId&&!dirty} onClick={()=>saveCurrent()}><Icon name="save"/>{t('studio.save')}</button>
    </header>
    <DimensionStudioGuide doc={doc} saved={!!st.designId&&!dirty} save={()=>saveCurrent()} view={()=>navigate('plane')} section={()=>setClip(0)}/>
    <div className={'spatial-workspace mobile-'+panel}>
      <aside className="spatial-tools panel">
        <section className="spatial-tool-section">
          <h3>{t('spatial.create')}</h3>
          <div className="spatial-tool-grid">{['select','point','segment','plane','circle','sphere','solid'].map(k=><Tip key={k} content={explanation('spatial.kind.'+k,'spatial.kind.'+k+'.help',k==='select'?undefined:spatialAbilityResearch(k==='solid'?'solid.'+solid:k))}><button disabled={k!=='select'&&(!canEdit||!hasSpatialAbility(cap,k==='solid'?'solid.'+solid:k))} className={'btn sm '+(tool===k?'active':'ghost')} onClick={()=>{setTool(k);setMode('draw')}}><Icon name={objectIcon(k)}/><span>{t('spatial.kind.'+k)}</span>{k!=='select'&&!hasSpatialAbility(cap,k==='solid'?'solid.'+solid:k)&&<Icon name="lock" size={12}/>}</button></Tip>)}</div>
          {tool==='solid'&&<select aria-label={t('spatial.kind.solid')} value={solid} onChange={e=>setSolid(e.target.value as typeof solid)}>{Object.keys(SOLID_ELEMENTS).map(k=><option key={k} value={k} disabled={!hasSpatialAbility(cap,'solid.'+k)}>{t('spatial.solid.'+k)} · {t('res.'+SOLID_ELEMENTS[k as typeof solid])}</option>)}</select>}
          <label className="spatial-check"><input type="checkbox" checked={st.guideMode} disabled={!canEdit} onChange={e=>st.set({guideMode:e.target.checked})}/>{t('spatial.createGuide')}<Help>{t('spatial.guide.help')}</Help></label>
        </section>
        <section className="spatial-tool-section">
          <h3>{t('spatial.workPlane')} <Help>{t('spatial.workPlane.help')}</Help><span className="spatial-level">{t('spatial.planeLevel.'+cap.planeLevel)}</span></h3>
          <div className="spatial-plane-presets">{['XY','XZ','YZ'].map((k,i)=><button className="btn ghost sm" key={k} onClick={()=>apply({...doc,spatial:{...doc.spatial,workPlaneId:undefined,workPlane:{x:0,y:0,z:0,rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,rz:0}}})}>{k}</button>)}</div>
          <select aria-label={t('spatial.workPlane')} value={doc.spatial.workPlaneId??''} onChange={e=>{if(e.target.value)usePlane(e.target.value)}}><option value="">{t('spatial.workPlane.preset')}</option>{resolved.filter(o=>o.kind==='plane').map(o=><option key={o.id} value={o.id} disabled={permissionIssues.has(o.id)}>{o.name??'#'+o.seq}</option>)}</select>
          <details className="spatial-details"><summary>{t('spatial.planeParameters')}</summary>
            <div className="spatial-properties">{['x','y','z','rx','ry','rz'].map(k=><label key={k}>{k.toUpperCase()}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?cap.planeLevel===3?15:90:.01} label={t('spatial.workPlane')+' '+k} disabled={!level||!angles.has(k)&&cap.planeLevel<1||angles.has(k)&&cap.planeLevel<3&&!!doc.spatial.workPlaneId} value={angles.has(k)?degrees(plane[k]??0):plane[k]??0} onValue={v=>changePlane({[k]:angles.has(k)?radians(v):v})}/></label>)}</div>
          </details>
          <button className="btn ghost sm spatial-wide" onClick={()=>navigate('plane')}><Icon name="plane"/>{t('spatial.view.plane')}</button>
        </section>
        <section className="spatial-tool-section">
          <h3>{t('spatial.reference')} <Help>{t('spatial.kind.planar.help')}</Help></h3>
          <select aria-label={t('spatial.reference')} value="" disabled={!canEdit} onChange={e=>addReference(Number(e.target.value),game.state.designs['d'+e.target.value]?.doc.dimension===3)}><option value="">{t('spatial.reference.pick')}</option>
            {game.state.designOrder.filter(id=>id!==st.designId&&(hasSpatialAbility(cap,'reference')||game.state.designs[id].doc.dimension!==3)).map(id=><option key={id} value={id.slice(1)}>{game.state.designs[id].name}</option>)}</select>
        </section>
        <details className="spatial-tool-section spatial-details" open>
          <summary>{t('spatial.construct')}<Help>{t('spatial.construct.help')}</Help></summary>
          <p className="dim">{t('spatial.construct.selection',{n:st.selection.length})}</p>
          <div className="spatial-tool-grid spatial-construct-grid">{(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere','planePoints','planeCircle','planeCenter','segmentPoints'] as SpatialConstruct[]).map(k=><Tip key={k} content={explanation('spatial.construct.'+k,'spatial.construct.'+k+'.help',spatialAbilityResearch('construct.'+k))}><button className="btn ghost sm" disabled={!hasSpatialAbility(cap,'construct.'+k)||!deriveSpatial(k,constructSources(k),0)||['planePoints','planeCircle'].includes(k)&&cap.planeLevel<2||k==='planeCenter'&&cap.planeLevel<1} onClick={()=>construct(k,k==='planeCenter'?(Math.abs(rotate3(v3(0,0,1),plane).y)>.9?1:Math.abs(rotate3(v3(0,0,1),plane).x)>.9?2:0):0)}>{t('spatial.construct.'+k)}</button></Tip>)}
            <button className="btn ghost sm" disabled={!hasSpatialAbility(cap,'construct.triplePoint')||!deriveSpatial('triplePoint',selection,1)} onClick={()=>construct('triplePoint',1)}>{t('spatial.construct.otherPoint')}</button>
          </div>
        </details>
      </aside>
      <div className="spatial-stage">
        <div className="spatial-camera-bar">
          <div className="spatial-transform-tools">{(['translate','rotate','scale'] as const).map((k,i)=><button key={k} title={t('spatial.'+k)+' · '+['G','R','S'][i]} className={'btn ghost sm '+(gizmo===k&&tool==='select'?'active':'')} onClick={()=>{setGizmo(k);setTool('select');setMode('draw')}}><Icon name={objectIcon(k)}/><span>{t('spatial.'+k)}</span><kbd>{['G','R','S'][i]}</kbd></button>)}</div>
          <span className="spatial-toolbar-separator"/>
          <select aria-label={t('spatial.view')} value={view} onChange={e=>navigate(e.target.value as SpatialView)}>{['free','front','back','left','right','top','bottom','plane'].map(v=><option key={v} value={v}>{t('spatial.view.'+v)}</option>)}</select>
          <IconButton label={t('studio.fit')+' · Home'} icon="fit" onClick={()=>fit('all')}/>
          <IconButton label={t('spatial.fitSelected')+' · F'} icon="goal" disabled={!st.selection.length} onClick={()=>fit('selected')}/>
          <IconButton label={t('spatial.snap')} icon="snap" active={st.snap} onClick={()=>st.set({snap:!st.snap})}/>
          <div className="spatial-mode-switch"><button className={'btn ghost sm '+(mode==='draw'?'active':'')} onClick={()=>setMode('draw')}>{t('spatial.mode.draw')}</button><button className={'btn ghost sm '+(mode==='observe'?'active':'')} onClick={()=>setMode('observe')}>{t('spatial.mode.observe')}</button></div>
          <details className="spatial-view-options"><summary aria-label={t('spatial.viewOptions')} title={t('spatial.viewOptions')}><Icon name="settings"/></summary><div>
            <strong>{t('spatial.viewOptions')}</strong>
            <label className="spatial-check"><input type="checkbox" checked={st.solveEnabled} onChange={e=>st.set({solveEnabled:e.target.checked})}/>{t('studio.solve.on')}</label>
            <label className="spatial-check"><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)}/>{t('spatial.showGrid')}</label>
            <label className="spatial-check"><input type="checkbox" checked={showBoundary} onChange={e=>setShowBoundary(e.target.checked)}/>{t('spatial.showBoundary')}</label>
            <label className="spatial-check"><input type="checkbox" checked={clip!==undefined} onChange={e=>setClip(e.target.checked?0:undefined)}/>{t('spatial.clip')}</label>
            {clip!==undefined&&<input aria-label={t('spatial.clip')} type="range" min="-1" max="1" step=".01" value={clip} onChange={e=>setClip(Number(e.target.value))}/>}
            <p className="dim">{t('spatial.visibility.help')}</p>
          </div></details>
          <IconButton label={t('spatial.shortcuts')} icon="codex" active={helpOpen} onClick={()=>setHelpOpen(v=>!v)}/>
        </div>
        <SpatialCanvas key={st.canvasEpoch} doc={doc} version={version} lookup={id=>game.state.designs[id]?.doc} analysis={canvasAnalysis} selected={st.selection} highlight={highlight} hidden={viewHidden} locked={locked} showGrid={showGrid} showBoundary={showBoundary} mode={mode} tool={canEdit?tool:'select'} solid={solid} gizmo={gizmo} editable={transformEditable} snap={st.snap} clip={clip} view={view} viewTick={viewTick} planeLevel={cap.planeLevel} fitMode={fitMode} navigate={navigate} fit={fit} camera={st.spatialEditor?.camera} cameraChanged={(camera,rotated)=>{const s=useStudio.getState();if(s.doc.dimension===3){s.set({spatialEditor:{...s.spatialEditor,camera}});if(rotated)setView('free')}}}
          select={choose} selectMany={(ids,extend)=>{st.select(extend?[...new Set([...st.selection,...ids])]:ids);setHighlight([]);setInspector('properties');if(mobile&&ids.length)setPanel('properties')}} draw={place} beginTransform={beginTransform} transform={(id,p)=>{transformMany([{id,p}])}} transformMany={transformMany} endTransform={endTransform}/>
        {helpOpen&&<div className="spatial-shortcuts panel"><div><strong>{t('spatial.shortcuts')}</strong><IconButton label={t('spatial.close')} icon="close" onClick={()=>setHelpOpen(false)}/></div><p>{t(mobile?'spatial.touchHint':'spatial.navigationHelp')}</p><p>{t('spatial.selectionHelp')}</p><dl>{[['G / R / S','spatial.transformHelp'],['H / Shift H','spatial.hideHelp'],['Alt H','spatial.showAll'],['/','spatial.isolateHelp'],['F / Home','spatial.focusHelp'],['Shift D','spatial.duplicate'],['Ctrl A','spatial.selectAll'],['Ctrl Z','studio.undo']].map(([key,label])=><div key={key}><dt><kbd>{key}</kbd></dt><dd>{t(label)}</dd></div>)}</dl></div>}
        {(isolated||viewHidden.size>0)&&<div className="spatial-visibility-banner"><Icon name={isolated?'goal':'eyeOff'} size={14}/><span>{isolated?t('spatial.isolated',{n:doc.spatial.objects.length-viewHidden.size}):t('spatial.hiddenCount',{n:doc.spatial.objects.filter(o=>viewHidden.has(o.id)).length})}</span><button className="btn ghost sm" onClick={isolated?()=>setIsolated(undefined):showAll}>{t(isolated?'spatial.exitIsolation':'spatial.showAll')}</button></div>}
        {commandOpen&&<form className="spatial-command" onSubmit={e=>{e.preventDefault();commandRun()}}><input autoFocus aria-label={t('spatial.command')} placeholder="sphere x=0 y=0 z=0 r=0.4" value={command} disabled={!canEdit} onChange={e=>setCommand(e.target.value)}/><button className="btn ghost sm" disabled={!command.trim()||!canEdit}>{t('spatial.run')}</button></form>}
        {error&&<div className="spatial-error" role="alert"><span>{error}</span><IconButton label={t('spatial.close')} icon="close" onClick={()=>setError('')}/></div>}
        <footer className="spatial-status"><span><Icon name={objectIcon(tool)} size={14}/>{t('spatial.kind.'+tool)}</span><span>{t('spatial.selectedCount',{n:st.selection.length})}</span><span className="spatial-status-solve" role="status">{!st.solveEnabled?t('studio.solve.off'):result.pending||economic.pending?t('spatial.pending'):t(ready?'spatial.ready':'spatial.unfinished')}</span><IconButton label={t('spatial.command')} icon="command" active={commandOpen} onClick={()=>setCommandOpen(v=>!v)}/></footer>
      </div>
      <aside className={'spatial-inspector panel inspector-'+(mobile&&panel==='analysis'?'analysis':inspector)}>
        <nav className="spatial-inspector-tabs">{(['properties','analysis'] as const).map(p=><button key={p} className={'btn ghost sm '+(inspector===p?'active':'')} onClick={()=>setInspector(p)}>{t(p==='analysis'?'studio.analysis':'spatial.properties')}</button>)}</nav>
        <div className="spatial-property-panel spatial-panel-scroll">
          {!selected?<div className="spatial-empty"><Icon name="select" size={30}/><h3>{t('spatial.noSelection')}</h3><p>{t('spatial.selectionHelp')}</p></div>:<>
            <div className="spatial-selection-heading"><Icon name={objectIcon(selected.kind)} size={22}/><div><strong>{selection.length>1?t('spatial.selectedCount',{n:selection.length}):objectLabel(selected)}</strong><small>{selection.length>1?t('spatial.multiEdit'):t('spatial.kind.'+selected.kind)+' · #'+selected.seq}</small></div><IconButton label={t('spatial.fitSelected')+' · F'} icon="goal" onClick={()=>fit('selected')}/></div>
            {selection.some(o=>locked.has(o.id))&&<p className="spatial-note"><Icon name="lock" size={14}/>{t('spatial.editLocked.help')}</p>}
            {missingResearch&&<p className="spatial-note">{t('spatial.permission',{research:t(R.research.get(missingResearch)?.nameKey??missingResearch)})}</p>}
            {viewHidden.has(selected.id)&&<p className="spatial-note">{t('spatial.hiddenSelection')}<button className="btn ghost sm" onClick={()=>toggleHidden(selected.id)}>{t('spatial.showObject')}</button></p>}
            {selection.length===1&&<>
              <SpatialName key={selected.id} value={selected.name??''} placeholder={objectLabel(selected)} disabled={!selectedEditable} onValue={name=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,name}:o)}})}/>
              {selected.frame&&<p className="dim">{t('spatial.frame.local')}</p>}
              {[['position',properties.filter(k=>!angles.has(k)&&k!=='r'&&k!=='scale')],['rotation',properties.filter(k=>angles.has(k))],['size',properties.filter(k=>k==='r'||k==='scale')]].map(([group,keys])=>(keys as string[]).length>0&&<fieldset key={group as string} className="spatial-property-group"><legend>{t('spatial.property.'+group)}</legend><div className="spatial-properties">{(keys as string[]).map(k=><label key={selected.id+':'+k}>{k==='r'?t('spatial.radius'):k==='scale'?t('spatial.scale'):k.replace(/^r/,'').toUpperCase()}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?cap.planeLevel===3?15:90:.01} disabled={!selectedEditable||!!selected.bind} label={'#'+selected.seq+' '+k} value={angles.has(k)?degrees(propertyValues?.[k]??0):propertyValues?.[k]??0} onValue={v=>{if(k!=='r'&&k!=='scale'||v>0)apply(updateSpatial(doc,selected.id,{[k]:angles.has(k)?radians(v):v},!!selected.frame))}}/></label>)}</div></fieldset>)}
              {selected.kind==='plane'&&<button className="btn sm spatial-wide" disabled={!selectedEditable} onClick={()=>usePlane(selected.id)}>{t('spatial.workPlane.use')}</button>}
              <label className="spatial-check"><input type="checkbox" checked={!!selected.guide} disabled={!selectedEditable} onChange={e=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,guide:e.target.checked}:o)}})}/>{t('spatial.guide')}<Help>{t('spatial.guide.help')}</Help></label>
              {selected.bind&&<p className="spatial-note">{t('spatial.bound',{sources:selected.bind.sources.map(id=>{const o=resolved.find(o=>o.id===id);return o?objectLabel(o)+' #'+o.seq:id}).join(', ')})}{selected.bind.sources.map(id=><button key={id} className="btn ghost sm" onClick={()=>choose(id)}>{t('spatial.inspectSource',{n:resolved.find(o=>o.id===id)?.seq??id})}</button>)}<button className="btn ghost sm" disabled={!selectedEditable} onClick={()=>apply(updateSpatial(doc,selected.id,selected.p))}>{t('spatial.unbind')}</button></p>}
            </>}
            <PaintControls result={economic.economy?.paint} doc={doc} selection={st.selection} commit={next=>apply(next as SpatialSigilDoc)} disabled={!selectedEditable}/>
            <div className="spatial-selection-actions">
              <IconButton label={t('spatial.hideSelected')+' · H'} icon="eyeOff" onClick={()=>hideSelected()}/>
              <IconButton label={t(isolated?'spatial.exitIsolation':'spatial.isolate')+' · /'} icon="goal" active={!!isolated} onClick={isolate}/>
              <IconButton label={t(selection.every(o=>locked.has(o.id))?'spatial.unlockSelected':'spatial.lockSelected')} icon={selection.every(o=>locked.has(o.id))?'unlock':'lock'} active={selection.some(o=>locked.has(o.id))} onClick={()=>toggleLock(st.selection)}/>
              <IconButton label={t('spatial.duplicate')+' · Shift D'} icon="duplicate" onClick={()=>duplicate()} disabled={!selectedEditable}/>
              <IconButton label={t('bp.delete')+' · Delete'} icon="trash" onClick={()=>apply(deleteSpatial(doc,st.selection),[])} disabled={!selectedEditable}/>
            </div>
            <Tip content={explanation('spatial.array','spatial.array.help','r.dimension.array')}><button className="btn ghost sm spatial-wide" onClick={()=>duplicate(true)} disabled={!hasSpatialAbility(cap,'array')||!selectedEditable}><Icon name="grid"/>{t('spatial.array')}{!hasSpatialAbility(cap,'array')&&<Icon name="lock" size={12}/>}</button></Tip>
          </>}
          {!selected&&<PaintControls result={economic.economy?.paint} doc={doc} selection={[]} commit={next=>apply(next as SpatialSigilDoc)} disabled={level===0}/>}
        </div>
        <div className="spatial-analysis-panel spatial-panel-scroll"><h3>{t('world.result.independent')}<Help>{t('world.result.independent.help')}</Help></h3>{!st.solveEnabled?<p>{t('studio.solve.off')}</p>:result.pending||economic.pending?<p role="status">{t('spatial.pending')}</p>:<>
          <p className="mono">{t('spatial.load')}: {fmtLoad(analysis.load,analysis.capacity)} · η {fmtPct(analysis.eta)}</p>
          <p>{t('spatial.cores',{n:analysis.spatial?.cores.length??0})} · {t('spatial.symmetry',{n:analysis.spatial?.symmetry??1})}</p>
          <div className="spatial-rates">{ELEMENTS.filter(e=>rates?.[e].gt(0)||(analysis.output[e]??0)>0).map(e=><div key={e}><span style={{color:`var(--${e})`}}>{t(`res.${e}`)}</span><span className="mono">{fmt(rates?.[e]??analysis.output[e],nf,true)}/s</span></div>)}</div>
          {displayedFusions.map((f,i)=><button key={i} className="spatial-fusion" onClick={()=>setHighlight([...f.spheres,...f.rings??[],...f.sources.flatMap(id=>analysis.spatial?.cores.find(c=>c.id===id)?.objectIds??[])])}>
            {t(`res.${f.product}`)} · {t(`spatial.route.${f.route??'geometric'}`)}<small>{t(f.route==='linked'?'spatial.planeAngle':'spatial.angle')} {fmt(f.angle,nf)}{f.route==='linked'?` · ${t('spatial.stability')} ${fmt(f.stability??0,nf)}`:''}</small><small>{f.spheres.join(' + ')}</small>
          </button>)}
          <PaintAnalysis result={economic.economy?.paint} highlight={setHighlight}/>
          {analysis.spatial?.issues.map((issue,i)=><button className="spatial-issue" key={i} onClick={()=>setHighlight(issue.ids)}>{t(`spatial.issue.${issue.key}`)} {issue.key==='permission'&&issue.detail?t('spatial.permission',{research:t(R.research.get(issue.detail)?.nameKey??issue.detail)}):issue.ids.join(', ')}</button>)}
          {analysis.lines.filter(l=>l.active&&l.phase!=='core').map(l=><button key={l.rule} className="spatial-fusion" onClick={()=>setHighlight(l.highlight)}>{t(`rule.${l.rule}`)} {l.mul?`×${fmt(l.mul,nf)}`:''}</button>)}
          {(!analysis.spatial?.complete||economic.economy?.spatialComplete===false)&&<p role="alert">{t('spatial.incomplete')}</p>}
        </>}
        {game.state.flags['dimension.migrated']===1&&<button className="btn ghost sm" onClick={()=>void downloadRetiredBackup().catch(e=>setError(String(e)))}>{t('spatial.legacyBackup')}</button>}
</div>
      </aside>
      <aside className="spatial-outliner panel">
        <div className="spatial-section-heading"><h3>{t('spatial.objects')} <span className="dim">{doc.spatial.objects.length}</span></h3><Help>{t('spatial.visibility.help')+' '+t('spatial.editLocked.help')}</Help><IconButton label={t('spatial.showAll')+' · Alt H'} icon="eye" disabled={!viewHidden.size&&!isolated} onClick={showAll}/><IconButton label={t(isolated?'spatial.exitIsolation':'spatial.isolate')+' · /'} icon="goal" active={!!isolated} disabled={!st.selection.length&&!isolated} onClick={isolate}/></div>
        <div className="spatial-object-filter"><Icon name="search" size={15}/><input aria-label={t('spatial.searchObjects')} placeholder={t('spatial.searchObjects')} value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<IconButton label={t('spatial.clearSearch')} icon="close" onClick={()=>setQuery('')}/>}</div>
        <div className="spatial-object-list">{filtered.map(o=><div key={o.id} data-object-id={o.id} className={(st.selection.includes(o.id)?'selected ':'')+(viewHidden.has(o.id)?'is-hidden ':'')+(locked.has(o.id)?'is-locked':'')}>
          <input type="checkbox" aria-label={t('spatial.selectObject',{n:o.seq})} checked={st.selection.includes(o.id)} onChange={e=>{st.select(e.target.checked?[...new Set([...st.selection,o.id])]:st.selection.filter(id=>id!==o.id));setInspector('properties')}}/>
          <button className="spatial-object-pick" aria-pressed={st.selection.includes(o.id)} title={'#'+o.seq+' '+objectLabel(o)+' · '+t('spatial.objectRow.help')} onClick={e=>pickRow(o.id,e.shiftKey,e.ctrlKey||e.metaKey)} onDoubleClick={()=>fit('selected')}><Icon name={objectIcon(o.kind)} size={16}/><span>{objectLabel(o)}</span><small>#{o.seq}</small></button>
          <IconButton label={t(viewHidden.has(o.id)?'spatial.showObject':'spatial.hideObject')+' · #'+o.seq} icon={viewHidden.has(o.id)?'eyeOff':'eye'} active={!viewHidden.has(o.id)} onClick={()=>toggleHidden(o.id)}/>
          <IconButton label={t(locked.has(o.id)?'spatial.unlockObject':'spatial.lockObject')+' · #'+o.seq} icon={locked.has(o.id)?'lock':'unlock'} active={locked.has(o.id)} onClick={()=>toggleLock([o.id])}/>
        </div>)}</div>
        {!filtered.length&&<p className="spatial-list-empty dim">{t(query?'spatial.noMatches':'spatial.noObjects')}</p>}
        <div className="spatial-outliner-footer"><button className="btn ghost sm" onClick={()=>st.select(filtered.filter(o=>!viewHidden.has(o.id)&&!locked.has(o.id)).map(o=>o.id))}>{t('spatial.selectAll')}</button><button className="btn ghost sm" disabled={!st.selection.length} onClick={()=>st.select([])}>{t('spatial.deselect')}</button><button className="btn ghost sm" disabled={!st.selection.length} onClick={()=>hideSelected(true)}>{t('spatial.hideOthers')}</button></div>
      </aside>
    </div>
    <nav className="spatial-mobile-tabs">{(['tools','properties','objects','analysis'] as const).map(p=><button key={p} className={'btn sm '+(panel===p?'active':'ghost')} onClick={()=>{setPanel(panel===p?'canvas':p);if(p==='properties'||p==='analysis')setInspector(p)}}><Icon name={p==='tools'?'edit':p==='properties'?'settings':p==='objects'?'slots':'load'} size={17}/>{t(p==='analysis'?'studio.analysis':'spatial.'+p)}</button>)}</nav>
  </div>
}
function propertyKeys(o:SpatialObject):string[] {
  if(o.kind==='segment')return ['ax','ay','az','bx','by','bz']
  const keys=['x','y','z'];if(['plane','circle','solid','planar','reference'].includes(o.kind))keys.push('rx','ry','rz')
  if(['sphere','circle','solid'].includes(o.kind))keys.push('r')
  if(['planar','reference'].includes(o.kind))keys.push('scale')
  return keys
}
