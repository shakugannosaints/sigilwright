import {useState} from 'react'
import './guide.css'
import {game} from '../runtime'
import {useUI} from '../store'
import {useStudio} from '../studio/studioStore'
import {hasDifferentPlaneDirections} from '../../core/spatial/math'
import {addSpatial,updateSpatial,resolveSpatial} from '../../core/spatial/ops'
import {spatialCapabilities,spatialEditPermission} from '../../core/spatial/permissions'
import type {Params} from '../../core/sigil/types'
import type {SpatialSigilDoc} from '../../core/spatial/types'
import {t} from '../../i18n'
export function DimensionStudioGuide({doc,saved,save,view,section}:{doc:SpatialSigilDoc;saved:boolean;save:()=>void;view:()=>void;section:()=>void}) {
  const [open,setOpen]=useState(false),p=game.state.dimensionProgress,visible=useUI(s=>s.settings.guide)
  if(!game.hasResearch('r.dimension.entry')||!visible||p.guideHidden||p.practices.orientation!==undefined&&p.guideDone.includes('orient')&&!open)return null
  const refs=resolveSpatial(doc).objects.filter(o=>o.kind==='planar'),st=useStudio.getState(),second=refs[1],turned=hasDifferentPlaneDirections(refs.map(o=>o.p)),locked=second&&st.spatialEditor?.locked?.includes(second.id)
  const step=p.practices.orientation!==undefined?'update':refs.length<2?'reference':!turned?'orientation':!saved?'view':'deploy'
  const orient=()=>{let next=doc;if(refs.length===1)next=addSpatial(next,'planar',{...refs[0].p,scale:(refs[0].p.scale??.25)*.75});const ref=next.spatial.objects.filter(o=>o.kind==='planar')[1];if(ref&&!locked){const first=resolveSpatial(next).objects.find(o=>o.id===refs[0].id)!,cap=spatialCapabilities(game.ctx()),planes:Params[]=[{rx:0,ry:0,rz:0,z:0},{rx:Math.PI/2,ry:0,rz:0,y:0},{rx:0,ry:Math.PI/2,rz:0,x:0}];for(const pose of planes){if(!hasDifferentPlaneDirections([first.p,pose]))continue;const candidate=updateSpatial(next,ref.id,pose);if(!spatialEditPermission(doc,candidate,cap)){st.commit(candidate,[ref.id]);break}}}}
  return <div className="dimension-studio-guide"><button className="btn ghost sm" onClick={()=>setOpen(v=>!v)}>{t('dimension.lesson.orient')}</button><span>{t('dimension.step.'+step)}</span>{refs.length>=1&&!turned&&<button className="btn ghost sm" disabled={!!locked} onClick={orient}>{t('dimension.orientShortcut')}</button>}<button className="btn ghost sm" onClick={()=>{view();section()}}>{t('dimension.checkView')}</button>{!saved&&<button className="btn ghost sm" disabled={!st.solveReady} onClick={save}>{t('studio.save')}</button>}<button className="btn ghost sm" onClick={()=>useUI.getState().setView('world')}>{t('nav.world')}</button>{open&&<p>{t('dimension.lesson.orient.body')}</p>}</div>
}
