import { useMemo } from 'react'
import { game,saveNow } from '../runtime'
import { useUI } from '../store'
import { t,useLocale } from '../../i18n'
import { Shell } from '../shell/Modals'
import { SigilThumb } from '../sigil/render'
import { SpatialThumb } from './SpatialThumb'
import { emptySpatialDoc } from '../../core/spatial/types'
import { addSpatial } from '../../core/spatial/ops'
import { PreviewPlaceholder,useSigilPreviews } from '../kit/PreviewPolicy'
import type { WorldPlan } from '../../core/save/worldPackage'
import { exportWorldPackage } from '../../core/save/worldPackage'
import { downloadText } from '../kit/download'
export function DimensionIntro({onClose}:{onClose:()=>void}) {
  useLocale();const previews=useSigilPreviews(),old=game.state.designOrder.map(id=>game.state.designs[id]).find(d=>d?.doc.dimension!==3)
  return <Shell title={t('dimension.intro.title')} onClose={onClose} className="world-intro"><div className="world-intro-art">{previews&&old?<SigilThumb doc={old.doc} size={156}/>:<PreviewPlaceholder size={156}/>}</div><p className="serif">{t('dimension.intro.body')}</p><p className="dim">{t('dimension.intro.keep')}</p><div className="world-buttons"><button className="btn primary" onClick={()=>{if(game.researchReady('r.dimension.entry'))game.research('r.dimension.entry');onClose();saveNow()}}>{t('dimension.enter')}</button><button className="btn ghost" onClick={onClose}>{t('dimension.skip')}</button></div></Shell>
}
export function WorldPlanPreview({plan,onClose}:{plan:WorldPlan;onClose:()=>void}) {
  useLocale();const previews=useSigilPreviews(),doc=useMemo(()=>{let doc=emptySpatialDoc();for(const p of plan.placements){const n=plan.blueprint.nodes.find(n=>n.id===p.node);if(n?.design)doc=addSpatial(doc,'reference',{...p.pose,did:Number(n.design.slice(1))})}return doc},[plan])
  return <Shell title={plan.name} onClose={onClose}><div className="world-intro-art">{previews?<SpatialThumb doc={doc} size={280} lookup={id=>game.state.designs[id]?.doc}/>:<PreviewPlaceholder size={160}/>}</div><p>{t('world.plan.preview')}</p><p>{t('world.members',{n:plan.placements.length})}</p>{plan.placements.map(p=>{const n=plan.blueprint.nodes.find(n=>n.id===p.node);return <p key={p.node}>{n?.design?game.state.designs[n.design]?.name:p.node} · {t('world.'+p.role)}</p>})}</Shell>
}
export function WorldEnding({onClose}:{onClose:()=>void}) {
  useLocale();const snapshot=game.state.worldEnding,previews=useSigilPreviews()
  const doc=useMemo(()=>{let doc=emptySpatialDoc();for(const p of snapshot?.layout.placements??[]){const n=snapshot?.blueprint.nodes.find(n=>n.id===p.node);if(n?.design)doc=addSpatial(doc,'reference',{...p.pose,did:Number(n.design.slice(1))})}return doc},[snapshot])
  if(!snapshot)return <Shell title={t('dimension.ending.title')} onClose={onClose}><p>{t('world.incomplete')}</p></Shell>
  return <Shell title={t('dimension.ending.title')} onClose={onClose} wide><div className="world-intro-art">{previews?<SpatialThumb doc={doc} size={240} lookup={id=>snapshot.designs[id]?.doc}/>:<PreviewPlaceholder size={180}/>}</div><p className="serif">{t('dimension.ending.body')}</p>{game.state.dimensionProgress.firstDeployment&&<p>{t('world.growth',{a:game.state.dimensionProgress.firstDeployment.members,b:snapshot.active?.length??snapshot.layout.placements.length})}</p>}<div className="world-ending-stats"><div><strong>{snapshot.active?.length??snapshot.layout.placements.length}</strong><span>{t('world.ending.members')}</span></div><div><strong>{Object.keys(snapshot.designs).length}</strong><span>{t('world.ending.works')}</span></div><div><strong>60 s</strong><span>{t('world.ending.autonomy')}</span></div></div><p>{t('dimension.ending.keep')}</p><div className="world-buttons"><button className="btn ghost" onClick={()=>downloadText(exportWorldPackage(game,snapshot),t('world.memorial')+'.txt')}>{t('world.memorial')}</button><button className="btn primary" onClick={()=>{onClose();useUI.getState().setView('world')}}>{t('dimension.ending.continue')}</button></div></Shell>
}
