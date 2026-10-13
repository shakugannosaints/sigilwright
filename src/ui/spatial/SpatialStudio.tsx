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
import { addSpatial, deleteSpatial, deriveSpatial, resolveSpatial, updateSpatial } from '../../core/spatial/ops'
import { center3, dist3, rotate3, v3 } from '../../core/spatial/math'
import { SOLID_ELEMENTS } from '../../core/spatial/solids'
import type { SpatialConstruct, SpatialKind, SpatialObject, SpatialSigilDoc, V3 } from '../../core/spatial/types'
import type { Params } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { fmt } from '../../core/math/format'
import { SpatialCanvas, type SpatialView } from './SpatialCanvas'
import { downloadRetiredBackup } from '../../core/save/retiredBackup'
import { validDimensionReferences } from '../../core/spatial/validate'
import './spatial.css'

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
  const [mode,setMode]=useState<'draw'|'observe'>('draw'),[tool,setTool]=useState('select'),[solid,setSolid]=useState<keyof typeof SOLID_ELEMENTS>('tetrahedron')
  const [gizmo,setGizmo]=useState<'translate'|'rotate'|'scale'>('translate'),[view,setView]=useState<SpatialView>('free'),[viewTick,setViewTick]=useState(0)
  const [panel,setPanel]=useState<'tools'|'objects'|'analysis'>('tools'),[hidden,setHidden]=useState<Set<string>>(new Set()),[solo,setSolo]=useState<string>(),[clip,setClip]=useState<number>()
  const [highlight,setHighlight]=useState<string[]>([]),[error,setError]=useState(''),[command,setCommand]=useState('')
  useEffect(()=>{setHidden(new Set());setSolo(undefined);setHighlight([]);setError('');setViewTick(n=>n+1)},[st.designId])
  const enabled=st.solveEnabled&&level>0,result=usePreview(doc,st.designId,undefined,enabled),analysis=result.analysis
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
  const selectedEditable=!!selected&&level>=toolStage(selected.kind)&&level>0
  const properties=selected?propertyKeys(selected):[]
  const choose=(id?:string,extend=false)=>{st.select(id?extend?[...new Set([...st.selection,id])]:[id]:[]);setHighlight([])}
  const apply=(next:SpatialSigilDoc,selection?:string[])=>{
    if(level===0){setError(t('spatial.issue.locked'));return}
    if(!validDimensionReferences(next,did=>game.state.designs[`d${did}`]?.doc,st.designId?Number(st.designId.slice(1)):undefined)){setError(t('spatial.issue.reference'));return}
    st.commit(next,selection);setError('')
  }
  const place=(a:V3,b:V3)=>{
    if(level<toolStage(tool)||level===0||tool==='select')return
    const p:Params={x:a.x,y:a.y,z:a.z,rx:doc.spatial.workPlane.rx??0,ry:doc.spatial.workPlane.ry??0,rz:doc.spatial.workPlane.rz??0,r:Math.max(.01,dist3(a,b)||.15)}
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
    const selected=doc.spatial.objects.filter(o=>st.selection.includes(o.id));if(!selected.length||selected.some(o=>level<toolStage(o.kind)))return
    let next=doc;const ids:string[]=[]
    for(let turn=1;turn<=(array?3:1);turn++) {
      const remap=new Map<string,string>()
      for(const o of selected) {
        const angle=array?turn*Math.PI/2:0,center=rotate3(center3(o.p),{rz:angle}),p={...o.p,x:center.x+(array?0:.05),y:center.y,z:center.z,rz:(o.p.rz??0)+angle}
        if(o.kind==='segment'){const a=rotate3(v3(o.p.ax,o.p.ay,o.p.az),{rz:angle}),b=rotate3(v3(o.p.bx,o.p.by,o.p.bz),{rz:angle});Object.assign(p,{ax:a.x+(array?0:.05),ay:a.y,az:a.z,bx:b.x+(array?0:.05),by:b.y,bz:b.z})}
        const bind=o.bind&&o.bind.sources.every(id=>remap.has(id))?{...o.bind,sources:o.bind.sources.map(id=>remap.get(id)!)}:undefined
        next=addSpatial(next,o.kind,p,{name:o.name,guide:o.guide,solid:o.solid,bind});const id=next.spatial.objects.at(-1)!.id;remap.set(o.id,id);ids.push(id)
      }
    }
    apply(next,ids)
  }
  const changePlane=(p:Params)=>apply({...doc,spatial:{...doc.spatial,workPlane:{...doc.spatial.workPlane,...p}}})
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
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveCurrent();return}
      if((e.target as HTMLElement)?.matches('input,textarea,select,[contenteditable]'))return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)useStudio.getState().redoAct();else useStudio.getState().undoAct()}
      if(e.key==='Delete'&&level>0){e.preventDefault();const s=useStudio.getState();apply(deleteSpatial(s.doc as SpatialSigilDoc,s.selection),[])}
      if(e.key==='Escape'){setTool('select');useStudio.getState().select([])}
    }
    window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
  },[level])
  const rates=useMemo(()=>economic.economy?designRates({...analysis,economy:economic.economy},game):undefined,[analysis,economic.economy,context])
  const dirty=isDirty(st),canEdit=level>0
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
      <select aria-label={t('spatial.view')} value={view} onChange={e=>{setView(e.target.value as SpatialView);setViewTick(n=>n+1)}}>{['free','front','back','left','right','top','bottom','plane'].map(v=><option key={v} value={v}>{t(`spatial.view.${v}`)}</option>)}</select>
      <button className="btn ghost sm" onClick={()=>setViewTick(n=>n+1)}>{t('studio.fit')}</button>
      <label><input type="checkbox" checked={st.snap} onChange={e=>st.set({snap:e.target.checked})}/>{t('spatial.snap')}</label>
      <label><input type="checkbox" checked={st.guideMode} disabled={level===0} onChange={e=>st.set({guideMode:e.target.checked})}/>{t('spatial.guide')}</label>
      <label><input type="checkbox" checked={clip!==undefined} onChange={e=>setClip(e.target.checked?0:undefined)}/>{t('spatial.clip')}</label>
      {clip!==undefined&&<input aria-label={t('spatial.clip')} type="range" min="-1" max="1" step=".01" value={clip} onChange={e=>setClip(Number(e.target.value))}/>}
      {result.pending&&<span role="status">{t('spatial.pending')}</span>}
    </div>
    <div className={`spatial-workspace mobile-${panel}`}>
      <aside className="spatial-tools panel">
        <h3>{t('spatial.tools')}</h3>
        <div className="spatial-tool-grid">{['select','point','segment','plane','circle','sphere','solid'].map(k=><button key={k} disabled={!canEdit||level<toolStage(k)} className={`btn sm ${tool===k?'active':'ghost'}`} onClick={()=>{setTool(k);setMode('draw')}}>{t(`spatial.kind.${k}`)}</button>)}</div>
        {tool==='solid'&&<select aria-label={t('spatial.kind.solid')} value={solid} onChange={e=>setSolid(e.target.value as typeof solid)}>{Object.keys(SOLID_ELEMENTS).map(k=><option key={k} value={k}>{t(`spatial.solid.${k}`)} · {t(`res.${SOLID_ELEMENTS[k as typeof solid]}`)}</option>)}</select>}
        <div className="spatial-tool-grid">{['translate','rotate','scale'].map(k=><button key={k} className={`btn sm ${gizmo===k?'active':'ghost'}`} onClick={()=>{setGizmo(k as typeof gizmo);setTool('select');setMode('draw')}}>{t(`spatial.${k}`)}</button>)}</div>
        <h3>{t('spatial.workPlane')}</h3>
        <div className="spatial-tool-grid">{['XY','XZ','YZ'].map((k,i)=><button className="btn ghost sm" key={k} onClick={()=>changePlane({rx:i===1?Math.PI/2:0,ry:i===2?Math.PI/2:0,rz:0})}>{k}</button>)}</div>
        <div className="spatial-properties">{['x','y','z','rx','ry','rz'].map(k=><label key={k}>{k}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?15:.01} label={`${t('spatial.workPlane')} ${k}`} disabled={!level} value={angles.has(k)?degrees(doc.spatial.workPlane[k]??0):doc.spatial.workPlane[k]??0} onValue={v=>changePlane({[k]:angles.has(k)?radians(v):v})}/></label>)}</div>
        <h3>{t('spatial.reference')}</h3>
        <select aria-label={t('spatial.reference')} value="" disabled={!canEdit} onChange={e=>addReference(Number(e.target.value),game.state.designs[`d${e.target.value}`]?.doc.dimension===3)}><option value="">{t('spatial.reference.pick')}</option>
          {game.state.designOrder.filter(id=>id!==st.designId&&(level>=6||game.state.designs[id].doc.dimension!==3)).map(id=><option key={id} value={id.slice(1)}>{game.state.designs[id].name}</option>)}</select>
        <h3>{t('spatial.construct')}</h3>
        <div className="spatial-tool-grid">{(['spherePlane','sphereSphere','triplePoint','circumsphere','insphere'] as SpatialConstruct[]).map(k=><button key={k} className="btn ghost sm" disabled={level<(k==='insphere'||k==='circumsphere'?4:2)||!st.selection.length} onClick={()=>construct(k)}>{t(`spatial.construct.${k}`)}</button>)}
          <button className="btn ghost sm" disabled={level<2||st.selection.length!==3} onClick={()=>construct('triplePoint',1)}>{t('spatial.construct.otherPoint')}</button>
        </div>
        {selected&&<><h3>{t('spatial.properties')} · #{selected.seq}</h3>
          <label><input type="checkbox" checked={!!selected.guide} disabled={!selectedEditable} onChange={e=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,guide:e.target.checked}:o)}})}/>{t('spatial.guide')}</label>
          <input aria-label={t('spatial.objectName')} value={selected.name??''} placeholder={t(`spatial.kind.${selected.kind}`)} onChange={e=>apply({...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.id===selected.id?{...o,name:e.target.value.slice(0,64)}:o)}})}/>
          <div className="spatial-properties">{properties.map(k=><label key={`${selected.id}:${k}`}>{k}{angles.has(k)?'°':''}<SpatialNumber step={angles.has(k)?15:.01} disabled={!selectedEditable||!!selected.bind} label={`#${selected.seq} ${k}`} value={angles.has(k)?degrees(selected.p[k]??0):selected.p[k]??0} onValue={v=>{if(k!=='r'&&k!=='scale'||v>0)apply(updateSpatial(doc,selected.id,{[k]:angles.has(k)?radians(v):v}))}}/></label>)}</div>
          {selected.bind&&<p>{t('spatial.bound',{sources:selected.bind.sources.join(', ')})} <button className="btn ghost sm" onClick={()=>apply(updateSpatial(doc,selected.id,selected.p))}>{t('spatial.unbind')}</button></p>}
          <button className="btn ghost sm" onClick={()=>duplicate()} disabled={!selectedEditable}>{t('spatial.duplicate')}</button>
          <button className="btn ghost sm" onClick={()=>duplicate(true)} disabled={level<6}>{t('spatial.array')}</button>
          <button className="btn ghost sm danger" disabled={!canEdit} onClick={()=>apply(deleteSpatial(doc,st.selection),[])}>{t('bp.delete')}</button>
        </>}
        <p className="dim">{t('spatial.toolHelp')}</p>
      </aside>
      <div className="spatial-stage">
        <SpatialCanvas doc={doc} version={version} lookup={id=>game.state.designs[id]?.doc} analysis={canvasAnalysis} selected={st.selection} highlight={highlight} hidden={hidden} solo={solo} mode={mode} tool={canEdit?tool:'select'} solid={solid} gizmo={gizmo} editable={selectedEditable} snap={st.snap} clip={clip} view={view} viewTick={viewTick}
          select={choose} draw={place} beginTransform={()=>st.snapshot()} transform={(id,p)=>st.live(updateSpatial(useStudio.getState().doc as SpatialSigilDoc,id,p),true)} endTransform={()=>{const s=useStudio.getState();s.commit(s.doc)}}/>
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
          <p className="mono">{t('spatial.load')}: {fmt(analysis.load,nf)} / {fmt(analysis.capacity,nf)} · η {fmt(analysis.eta,nf)}</p>
          <p>{t('spatial.cores',{n:analysis.spatial?.cores.length??0})} · {t('spatial.symmetry',{n:analysis.spatial?.symmetry??1})}</p>
          <div className="spatial-rates">{ELEMENTS.filter(e=>rates?.[e].gt(0)||(analysis.output[e]??0)>0).map(e=><div key={e}><span style={{color:`var(--${e})`}}>{t(`res.${e}`)}</span><span className="mono">{fmt(rates?.[e]??analysis.output[e],nf,true)}/s</span></div>)}</div>
          {displayedFusions.map((f,i)=><button key={i} className="spatial-fusion" onClick={()=>setHighlight([...f.spheres,...f.sources.flatMap(id=>analysis.spatial?.cores.find(c=>c.id===id)?.objectIds??[])])}>
            {t(`res.${f.product}`)} · {t('spatial.angle')} {fmt(f.angle,nf)}<small>{f.spheres.join(' + ')}</small>
          </button>)}
          {analysis.spatial?.issues.map((issue,i)=><button className="spatial-issue" key={i} onClick={()=>setHighlight(issue.ids)}>{t(`spatial.issue.${issue.key}`)} {issue.ids.join(', ')}</button>)}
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
