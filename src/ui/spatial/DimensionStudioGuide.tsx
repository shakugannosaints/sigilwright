import {useState} from 'react'
import './guide.css'
import {game} from '../runtime'
import {useUI} from '../store'
import {useStudio} from '../studio/studioStore'
import {addSpatial,updateSpatial} from '../../core/spatial/ops'
import {spatialCapabilities,spatialEditPermission} from '../../core/spatial/permissions'
import type {SpatialSigilDoc} from '../../core/spatial/types'
import {t} from '../../i18n'
export function DimensionStudioGuide({doc,saved,save,view,section}:{doc:SpatialSigilDoc;saved:boolean;save:()=>void;view:()=>void;section:()=>void}) {
  const [open,setOpen]=useState(false),p=game.state.dimensionProgress,visible=useUI(s=>s.settings.guide)
  if(!game.hasResearch('r.dimension.entry')||!visible||p.guideHidden||p.practices.orientation!==undefined&&!open)return null
  const refs=doc.spatial.objects.filter(o=>o.kind==='planar'),st=useStudio.getState(),second=refs[1],turned=second&&Math.abs(second.p.rx??0)>1e-6
  const step=refs.length<2?'reference':!turned?'orientation':!saved?'view':!p.practices.orientation?'deploy':'update'
  const orient=()=>{let next=doc;if(refs.length===1)next=addSpatial(next,'planar',{...refs[0].p,scale:(refs[0].p.scale??.25)*.75});const ref=next.spatial.objects.filter(o=>o.kind==='planar')[1];if(ref){next=updateSpatial(next,ref.id,{rx:Math.PI/2});if(!spatialEditPermission(doc,next,spatialCapabilities(game.ctx())))st.commit(next,[ref.id])}}
  return <div className="dimension-studio-guide"><button className="btn ghost sm" onClick={()=>setOpen(v=>!v)}>{t('dimension.lesson.orient')}</button><span>{t('dimension.step.'+step)}</span>{refs.length>=1&&!turned&&<button className="btn ghost sm" onClick={orient}>{t('dimension.orientShortcut')}</button>}<button className="btn ghost sm" onClick={()=>{view();section()}}>{t('dimension.checkView')}</button>{!saved&&<button className="btn ghost sm" disabled={!st.solveReady} onClick={save}>{t('studio.save')}</button>}<button className="btn ghost sm" onClick={()=>useUI.getState().setView('world')}>{t('nav.world')}</button>{open&&<p>{t('dimension.lesson.orient.body')}</p>}</div>
}
