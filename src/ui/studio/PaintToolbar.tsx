import { useEffect, useState } from 'react'
import { BASE_ELEMENTS, FUSED_ELEMENTS, ELEMENTS, type ElementId } from '../../core/sigil/types'
import { ELEMENT_COLORS } from '../../core/elements'
import type { PaintEditor } from '../../core/paint/drawing'
import { editStroke, replaceDrawingColor } from '../../core/paint/drawing'
import { closedPaintPath } from '../../core/paint/areas'
import { shapesFrame } from '../../core/sigil/ops'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useUI } from '../store'
import { Help, Tip } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { useEditorState } from './studioStore'
import type { PaintResult } from '../../core/paint/types'
import { assertPaintEdit, canPaintTool, paintContext } from '../../core/paint/progression'
import { PAINT_STARS } from '../../core/paint/stars'
import { PaintRefinement } from './PaintRefinement'
import './paint.css'

export function PaintToolbar({result}:{result?:PaintResult}) {
  useLocale()
  const st=useEditorState(),p=st.planarPaint
  const [more,setMore]=useState(false)
  const [options,setOptions]=useState(false)
  const [replaceFrom,setReplaceFrom]=useState<ElementId>('fire')
  const set=(change:Partial<PaintEditor>)=>st.set({planarPaint:{...p,...change}})
  const choose=(mode:PaintEditor['mode'])=>set({mode,...(mode==='picker'?{}:{target:mode,erase:false}),...(mode==='fill'&&!canPaintTool(context,p.fillRange==='region'?'fill':p.fillRange)?{fillRange:'region' as const}:{})})
  const sub=st.selection.length===1?st.doc.shapes.find(s=>s.id===st.selection[0]&&s.prim==='sub'):undefined
  const child=sub?game.state.designs['d'+sub.p.did]:undefined
  const color=ELEMENT_COLORS[p.color]
  const context=paintContext(game.state)
  const nextRefinement=PAINT_STARS.find(s=>Object.keys(s.targets).length>0&&game.starReady(s.id))
  const rights=JSON.stringify([context?.tools,context?.colors])
  useEffect(()=>{
    if(!context)return
    const change:Partial<PaintEditor>={}
    if(!context.colors.includes(p.color))change.color=context.colors[0]
    if(p.target==='fill'&&!canPaintTool(context,p.fillRange==='region'?'fill':p.fillRange)){change.target='stroke';change.mode='stroke';change.range='whole'}
    if(p.target==='stroke'&&p.range!=='whole'&&!canPaintTool(context,'section'))change.range='whole'
    if(Object.keys(change).length)set(change)
  },[rights])
  const basic:ElementId[]=[...BASE_ELEMENTS,...FUSED_ELEMENTS,'aether']
  const clear=()=>st.commit({...st.doc,areaPaint:undefined,paint:undefined,shapes:st.doc.shapes.map(s=>s.paint||s.ink?{...s,paint:[]}:s)},st.selection)
  const status=st.paintStatus??'pending'
  const selected=st.doc.shapes.filter(s=>st.selection.includes(s.id)&&!s.guide)
  return <section className="studio-tools paint-toolbar panel" data-paint-toolbar aria-label={t('paint.editor.title')}>
    <header className="paint-mode-head">
      <button className="btn ghost sm" data-paint-draw onClick={()=>st.setTool('select')}><Icon name="select" size={14}/>{t('paint.editor.draw')}</button>
      <strong>{t('paint.editor.title')}</strong><span className="paint-mobile-current"><i className="paint-current-dot" aria-hidden style={{background:color}}/>{t('res.'+p.color)}</span><Help title={t('paint.editor.title')} article="painting" section="workflow">{t('paint.editor.help')}</Help>
      <button className="btn ghost sm" data-paint-stars onClick={()=>{useUI.setState({starSky:'paintDust',starFocus:'s.paintDust.entry'});useUI.getState().setView('stars')}}>{t('coating.starLink')}</button>
    </header>
    <Tip content={st.name}><div className="paint-owner"><span>{t('paint.editor.editing')}</span><strong>{st.name}</strong>{st.designId&&<span className="mono">#{st.designId.slice(1)}</span>}</div></Tip>
    {st.paintReturn&&<button className="btn ghost sm paint-return" onClick={()=>{st.set({paintOpenDesign:st.paintReturn!.id});useUI.getState().openStudio(st.paintReturn!.id)}}>{t('paint.editor.returnParent',{name:st.paintReturn.name})}</button>}
    <div className="paint-tool-buttons" role="group" aria-label={t('paint.editor.tools')}>
      {(['fill','stroke','picker'] as const).map((mode,i)=><Tip key={mode} label={t('paint.editor.'+mode)} target={{ id: 'painting', section: 'paint.editor.hint.'+(mode==='stroke'?'whole':mode) }} content={t('paint.editor.hint.'+(mode==='stroke'?'whole':mode))}><button className={`paint-tool ${p.mode===mode&&!p.erase?'on':''}`} data-paint-tool={mode} disabled={mode==='fill'&&!canPaintTool(context,'fill')} aria-pressed={p.mode===mode&&!p.erase} onClick={()=>choose(mode)}><Icon name={['bucket','brush','eyedropper'][i]} size={18}/><span>{t('paint.editor.'+mode)}</span></button></Tip>)}
      <Tip label={t('paint.editor.erase')} target={{ id: 'painting', section: 'workflow' }} content={t('paint.editor.erase.help')}><button className={`paint-tool ${p.erase?'on':''}`} data-paint-tool="erase" aria-pressed={p.erase} onClick={()=>set({mode:p.target,erase:!p.erase})}><Icon name="eraser" size={18}/><span>{t('paint.editor.erase')}</span></button></Tip>
    </div>
    <div className="paint-color-heading"><span className="paint-current-dot" style={{background:color}}/><strong>{t('res.'+p.color)}</strong><span className="dim">{t(p.erase?'paint.editor.erasing.'+p.target:'paint.editor.current')}</span></div>
    {context?<><small className="paint-quota mono">{result?.complete&&result.regionsComplete!==false?t('coating.quota',{used:result.used.toFixed(2),budget:result.budget}):t('coating.unresolved')}{result?.complete&&result.dilution<1?' · '+t('coating.effective',{n:Math.round(result.dilution*1000)/10}):''}</small>
      {!context.colors.includes(p.color)&&<small className="dim">{t('paint.editor.colorLocked')}</small>}</>:<small className="dim">{t('paint.editor.studyRequired')}</small>}
    <div className="paint-swatches" role="group" aria-label={t('coating.color')}>
      {(more&&game.state.flags.ending?[...basic,...ELEMENTS.filter(e=>!basic.includes(e))]:basic).map(e=><Tip key={e} label={t('res.'+e)} target={{ id: 'coating', section: 'palette', term: 'paint.color' }} content={t('paint.editor.swatch.help', { color: t('res.'+e) })}><button className={`paint-swatch ${e===p.color?'on':''}`} style={{'--paint-color':ELEMENT_COLORS[e]} as React.CSSProperties} data-paint-color={e} disabled={!context?.colors.includes(e)} aria-label={t('res.'+e)} aria-pressed={e===p.color} onClick={()=>set({color:e,erase:false,mode:p.target})}><i/><span>{t('res.'+e)}</span></button></Tip>)}
      <button className="paint-more" aria-expanded={more} onClick={()=>setMore(!more)}>{t(more?'paint.editor.fewerColors':'paint.editor.moreColors')}</button>
    </div>
    {p.target==='stroke'&&p.mode!=='picker'&&<div className="paint-range-buttons" role="group" aria-label={t('paint.editor.range')}>
      {(['whole','section','range'] as const).map(range=><button key={range} className={range===p.range?'on':''} data-paint-range={range} disabled={range!=='whole'&&!canPaintTool(context,'section')} aria-pressed={range===p.range} onClick={()=>set({range})}>{t('paint.editor.range.'+range)}</button>)}
    </div>}
    <button className="paint-mobile-options" aria-expanded={options} onClick={()=>setOptions(!options)}>{t('paint.editor.options')} {options?'⌃':'⌄'}</button>
    {p.target==='fill'&&p.mode!=='picker'&&<div className="paint-range-buttons" role="group" aria-label={t('paint.editor.fillRange')}>
      {(['region','band','confluence'] as const).map(range=><button key={range} className={range===(p.fillRange??'region')?'on':''} data-paint-fill-range={range} disabled={!canPaintTool(context,range==='region'?'fill':range)} aria-pressed={range===(p.fillRange??'region')} onClick={()=>set({fillRange:range})}>{t('paint.editor.fillRange.'+range)}</button>)}
    </div>}
    <div className="paint-options-body" data-open={options}>
    <div className="paint-operation-hint an-eyebrow-row">{t('paint.editor.'+(p.mode==='picker'?'picker':p.target))}<Help title={t('paint.editor.'+(p.mode==='picker'?'picker':p.target))} article="painting" section={'paint.editor.hint.'+(p.mode==='picker'?'picker':p.target==='fill'?p.fillRange==='band'||p.fillRange==='confluence'?p.fillRange:'fill':p.range)}>{t(p.mode==='picker'?'paint.editor.hint.picker':p.target==='fill'?p.fillRange==='band'||p.fillRange==='confluence'?'paint.editor.hint.'+p.fillRange:'paint.editor.hint.fill':'paint.editor.hint.'+p.range)}</Help></div>
    {p.target==='fill'&&p.fillRange==='confluence'&&p.mode!=='picker'&&<label className="paint-band-width">{t('paint.editor.bandWidth')}<input className="field" type="number" min="1" max="80" aria-label={t('paint.editor.bandWidth')} value={Math.round((p.fusionWidth??.2)*100)} onChange={e=>{const n=Number(e.target.value);if(n>=1&&n<=80)set({fusionWidth:n/100})}}/></label>}
    <div className="paint-quick-options">
      <label><input type="checkbox" checked={p.selectedOnly} onChange={e=>set({selectedOnly:e.target.checked})}/>{t('paint.editor.selectedOnly')}</label>
      <label><input type="checkbox" checked={p.showAreas} onChange={e=>set({showAreas:e.target.checked})}/>{t('paint.editor.showAreas')}</label>
      {p.target==='stroke'&&<label><input type="checkbox" checked={p.sourceSnap??true} onChange={e=>set({sourceSnap:e.target.checked})}/>{t('paint.editor.sourceSnap')}</label>}
    </div>
    <div className="paint-symmetry">
      <label>{t('paint.editor.rotations')}<select className="field" aria-label={t('paint.editor.rotations')} value={p.rotations} onChange={e=>set({rotations:Number(e.target.value)})}>{[1,2,3,4,5,6,8,12].map(n=><option key={n} value={n}>{n===1?t('paint.editor.off'):'×'+n}</option>)}</select></label>
      <label><input type="checkbox" checked={p.mirror} onChange={e=>set({mirror:e.target.checked})}/>{t('paint.editor.mirror')}</label>
    </div>
    <details className="paint-editor-details">
      <summary>{t('paint.editor.details')} <Help title={t('paint.editor.details')} article="painting" section="precision">{t('paint.editor.preciseBrief')}</Help></summary>
      <div className="paint-fields">
        <label>{t('coating.strength')}<input className="field" aria-label={t('coating.strength')} type="number" min="1" max="100" value={Math.round(p.strength*100)} onChange={e=>{const n=Number(e.target.value);if(n>=1&&n<=100)set({strength:n/100})}}/></label>
        <label>{t('paint.editor.axis')}<input className="field" type="number" aria-label={t('paint.editor.axis')} value={p.axis} onChange={e=>set({axis:Number(e.target.value)||0})}/></label>
        {(['cx','cy'] as const).map(key=><label key={key}>{t('paint.editor.center.'+key)}<input className="field" type="number" step=".01" aria-label={t('paint.editor.center.'+key)} value={p[key]} onChange={e=>set({[key]:Number(e.target.value)||0})}/></label>)}
        {(['rangeFrom','rangeTo'] as const).map((key,i)=><label key={key}>{t(i?'coating.to':'coating.from')}<input className="field" aria-label={t(i?'coating.to':'coating.from')} type="number" min="0" max="100" step=".1" value={Math.round(p[key]*1000)/10} onChange={e=>{const n=Number(e.target.value);if(n>=0&&n<=100)set({[key]:n/100})}}/></label>)}
      </div>
      <div className="paint-actions"><button className="btn ghost sm" onClick={()=>set({cx:0,cy:0})}>{t('paint.editor.origin')}</button><button className="btn ghost sm" disabled={!selected.length} onClick={()=>{const f=shapesFrame(st.doc,st.selection);if(f)set({cx:f.c.x,cy:f.c.y})}}>{t('paint.editor.selectionCenter')}</button></div>
      <div className="paint-actions"><button className="btn sm" disabled={!selected.length||p.rangeFrom===p.rangeTo} onClick={()=>{try{
        assertPaintEdit(context,p.rangeFrom===0&&p.rangeTo===1?'stroke':'section',p.erase?undefined:p.color)
        let next=st.doc
        for(const s of selected){const closed=closedPaintPath(s)
          const bands=p.rangeFrom<p.rangeTo?[{from:p.rangeFrom,to:p.rangeTo}]:closed?[{from:p.rangeFrom,to:1},{from:0,to:p.rangeTo}]:[{from:p.rangeTo,to:p.rangeFrom}]
          next=editStroke(next,[s.id],bands,p.erase?undefined:p.color,p.strength)
        }
        st.commit(next,st.selection)
      }catch(error){useUI.getState().toast({tone:'plain',titleKey:error instanceof Error?error.message:'paint.invalid'})}}}>{t('paint.editor.applySelected',{n:selected.length})}</button>
        <button className="btn ghost sm" disabled={!st.doc.areaPaint?.fills.length&&!st.doc.paint?.bands.length&&!st.doc.shapes.some(s=>s.paint?.length||s.ink?.length)} onClick={clear}>{t('paint.editor.clearAll')}</button></div>
      <div className="paint-replace"><label>{t('paint.editor.replaceFrom')}<select className="field" value={replaceFrom} aria-label={t('paint.editor.replaceFrom')} onChange={e=>setReplaceFrom(e.target.value as ElementId)}>{ELEMENTS.map(e=><option key={e} value={e}>{t('res.'+e)}</option>)}</select></label><span>→ {t('res.'+p.color)}</span><button className="btn ghost sm" disabled={replaceFrom===p.color} onClick={()=>{try{assertPaintEdit(context,'stroke',p.color);st.commit(replaceDrawingColor(st.doc,replaceFrom,p.color),st.selection)}catch(error){useUI.getState().toast({tone:'plain',titleKey:error instanceof Error?error.message:'paint.invalid'})}}}>{t('paint.editor.replaceAll')}</button></div>
      <div className="an-eyebrow-row">{t('coating.title')}<Help title={t('coating.title')} article="coating" section="reading">{t('paint.editor.economyHint')}</Help></div>
      {nextRefinement&&<PaintRefinement id={nextRefinement.id}/>}
    </details>
    </div>
    {sub&&<div className="paint-child-edit"><span>{t('paint.editor.childTarget',{name:child?.name??'#'+sub.p.did})}</span><small>{t(child?.id===st.designId?'paint.editor.selfHint':'paint.editor.childShared')}</small>{child?.id!==st.designId&&<button className="btn sm" disabled={!child} onClick={()=>{if(!child)return;st.set({paintOpenDesign:child.id,paintReturn:st.designId?{id:st.designId,name:st.name,childId:child.id}:undefined});useUI.getState().openStudio(child.id)}}>{t('paint.editor.openChild')}</button>}</div>}
    {p.target==='fill'&&(p.fillRange??'region')==='region'&&p.mode!=='picker'&&status!=='ready'&&<div className="paint-status" role="status">{t('paint.editor.'+status)}{status==='error'&&<button className="btn ghost sm" onClick={()=>st.set({paintRetry:st.paintRetry+1})}>{t('paint.editor.retry')}</button>}</div>}
  </section>
}
