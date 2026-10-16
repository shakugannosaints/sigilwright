import { create } from 'zustand'
import type { ReactNode } from 'react'
import { useUI } from '../store'
import { GLOSSARY } from '../kit/glossary'
import { PAINT_LAWS } from '../../core/paint/types'

export interface WikiTarget { id: string; term?: string; section?: string }
export interface WikiDetail { title: ReactNode; content: ReactNode; related?: string[] }
export const referenceTargetForResearch=(id:string):WikiTarget=>({id:'research-reference',section:'research-'+id})
export const referenceTargetForRule=(id:string):WikiTarget=>({id:'law-reference',section:'rule-'+id})
const topics: Record<string, string> = {
  regionFill:'painting',strokePaint:'painting',
  studio:'dimension',worldLayout:'dimension',worldCore:'dimension',worldSupport:'dimension',boundarySphere:'dimension',sphereDomain:'dimension',workPlane:'dimension',spatialCircle:'dimension',geometricConfluence:'dimension',dimension:'dimension',fusion3:'node-reference',fireWind:'dimension',earthWater:'dimension',fireEarthWater:'dimension',fireEarthWind:'dimension',fireWaterWind:'dimension',earthWaterWind:'dimension',
  coating:'coating',paintQuota:'coating',researchUnlock:'research',solve:'solve',sigilPreviews:'dimension',secondary:'node-reference',tertiary:'node-reference',fusion:'node-reference',furnace:'node-reference',
  reforge: 'stardust', ascend: 'crown', unity: 'seal', stardust: 'stardust', crown: 'crown', seal: 'seal',
  generator: 'generator', resonance: 'generator', k: 'generator', quality: 'generator', basefour: 'generator',
  amplifier: 'amplifier', multiplier: 'amplifier', throughput: 'amplifier',
  condenser: 'condenser', mana: 'condenser', altar: 'altar', insight: 'altar',
  sub: 'sub', subcore: 'sub', embedded: 'sub', embedEfficiency: 'sub', embedDepth: 'sub-transfer',
  inscription: 'inscription', insring: 'inscription', insletter: 'inscription', insslot: 'inscription', inscap: 'inscription', inssystem: 'inscription',
  ley: 'ley', leychart: 'ley', catalog: 'album', named: 'trial', curio: 'trial', trial: 'trial',
  efficiency: 'efficiency', budget: 'efficiency', load: 'efficiency',
  routing: 'routing', blueprint: 'blueprint', slot: 'blueprint', node: 'blueprint', flow: 'blueprint',
  familiar: 'automation', offline: 'offline', chart: 'stars', sky: 'stars', star: 'stars',
  research: 'research', forge: 'pricing', rewrite: 'pricing', ink: 'pricing', ward: 'research',
  sigil: 'orientation', design: 'orientation', workshop: 'orientation',
}
export function topicForTerm(id: string): string {
  if(id.startsWith('paint.'))return 'coating'
  if(id.startsWith('space.')||id.startsWith('core.space.')||id.startsWith('st.space.'))return 'dimension'
  if(id.startsWith('curio.'))return 'trial'
  if(topics[id])return topics[id]
  return GLOSSARY.find(e=>e.id===id)?.nameKey.startsWith('rule.')?'law-reference':'term-index'
}
export function referenceTargetForTerm(id: string): WikiTarget {
  const topic=topicForTerm(id),entry=GLOSSARY.find(e=>e.id===id)
  if(topic==='law-reference'&&entry)return {id:topic,section:'rule-'+entry.nameKey.slice(5)}
  if(topic==='coating')return {id:topic,section:id==='paintQuota'?'quota':PAINT_LAWS.includes(id.slice(6) as typeof PAINT_LAWS[number])?'law-'+id.slice(6):'reading'}
  if(id==='fusion3')return {id:topic,section:'node-fusion3'}
  if(topic==='dimension'){
    const section=id==='sigilPreviews'?'previews':id.startsWith('core.space.')?'solids':id.startsWith('st.space.')?(['insphere','circumsphere'].includes(id.slice(9))?'solids':['st.space.duality','st.space.symmetry'].includes(id)?'duality':id==='st.space.link'?'links':'fusion')
      :['worldLayout','worldSupport','space.instance'].includes(id)?'world':id==='worldCore'?'ending':id==='workPlane'?'planes'
      :['space.ring','space.planeAngle','space.stability'].includes(id)?'links':['geometricConfluence','space.source','space.angle','space.normal','space.transverse','space.mean'].includes(id)?'fusion':'geometry'
    return {id:topic,section}
  }
  return topic==='term-index'?{id:topic,term:id}:{id:topic}
}
/** Ephemeral reading context, never written to a game save or display preferences. */
export const useWikiReference = create<{ target?: WikiTarget; reading?:WikiTarget; detail?: WikiDetail; nonce: number }>(() => ({ nonce: 0 }))
export function openWiki(target: WikiTarget, detail?: WikiDetail) {
  useWikiReference.setState(s => ({ target, reading:target, detail: target.id === 'context' ? detail : s.detail, nonce: s.nonce + 1 }))
  useUI.getState().setModal(null)
  useUI.getState().focusCodex(`wiki:${target.id}`)
}
useUI.subscribe((state, previous) => {
  if (state.gameNonce !== previous.gameNonce) useWikiReference.setState({ target: undefined, reading:undefined, detail: undefined })
})
/** A complete first sentence, capped at a word boundary for unusually long definitions. */
export function explanationSummary(text: string): string {
  const first = text.trim().split(/\n/)[0].match(/^.*?[。！？]|^.*?[.!?](?=\s|$)/)?.[0] ?? text.trim().split(/\n/)[0]
  if (first.length <= 180) return first
  const prefix = first.slice(0, 170), space = prefix.lastIndexOf(' ')
  return `${space > 100 ? prefix.slice(0, space) : prefix}…`
}
