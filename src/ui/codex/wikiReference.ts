import { create } from 'zustand'
import type { ReactNode } from 'react'
import { useUI } from '../store'
import { GLOSSARY } from '../kit/glossary'
import { PAINT_LAWS } from '../../core/paint/types'
import { WIKI_ENTRIES } from './wikiCatalog'
import { CALCULATION_TERMS } from '../kit/calculations'

export interface WikiTarget { id: string; term?: string; section?: string; search?: string }
export interface WikiDetail { title: ReactNode; content: ReactNode; related?: string[] }
export const referenceTargetForResearch=(id:string):WikiTarget=>({id:'research-reference',section:'research-'+id})
export const referenceTargetForRule=(id:string):WikiTarget=>({id:'law-reference',section:'rule-'+id})
export const referenceTargetForNamed=(id:string,ley=false):WikiTarget=>({id:ley?'ley':'named-reference',section:(ley?'ley-named-':'named-')+id})
export const referenceTargetForNode = (id: string): WikiTarget => ({ id: 'node-reference', section: 'node-' + id })
const topics: Record<string, string> = {
  regionFill:'painting',strokePaint:'painting',
  studio:'orientation', designLibrary:'orientation', weeklyTrial:'weekly',
  coating:'coating',paintQuota:'coating',researchUnlock:'research',solve:'solve',sigilPreviews:'solve',wikiPreviews:'solve',secondary:'node-reference',tertiary:'node-reference',fusion:'node-reference',furnace:'node-reference',
  reforge: 'stardust', ascend: 'crown', unity: 'seal', stardust: 'stardust', crown: 'crown', seal: 'seal',
  generator: 'generator', resonance: 'generator', resonanceBase: 'generator', productionBase: 'generator', k: 'generator', quality: 'workshop-analysis', basefour: 'generator',
  coreOverlap: 'overlap', core: 'workshop-analysis', curveContribution: 'workshop-analysis', speedrun: 'speedrun',
  amplifier: 'amplifier', multiplier: 'amplifier', throughput: 'amplifier',
  ampWeight:'amplifier',ampThroughput:'amplifier',ampScore:'amplifier',ampStrokeCost:'amplifier',ampParticipation:'amplifier',
  ampBaseThroughput:'amplifier',ampGeometricThroughput:'amplifier',ampFollow:'amplifier',
  ampChain:'amplifier',ampEfficiency:'amplifier',ampFullDepth:'amplifier',ampPaintFollow:'amplifier',
  condenser: 'condenser', mana: 'condenser', altar: 'altar', insight: 'altar',
  sub: 'sub', subcore: 'sub', embedded: 'sub', embedEfficiency: 'sub', embedDepth: 'sub-transfer',
  inscription: 'inscription', insring: 'inscription', insletter: 'inscription', insslot: 'inscription', inscap: 'inscription', inssystem: 'inscription',
  ley: 'ley', leychart: 'ley', catalog: 'album', named: 'named-reference', curio: 'named-reference', trial: 'trial',
  efficiency: 'efficiency', budget: 'efficiency', load: 'efficiency',
  routing: 'routing', splitter: 'node-reference', merger: 'node-reference', blueprint: 'blueprint', slot: 'blueprint', node: 'blueprint', flow: 'blueprint',
  familiar: 'automation', offline: 'offline', chart: 'stars', sky: 'stars', star: 'stars',
  research: 'research', forge: 'pricing', rewrite: 'pricing', ink: 'pricing', ward: 'research',
  sigil: 'orientation', design: 'orientation', workshop: 'upgrade-reference',
}
export function topicForTerm(id: string): string {
  if (id.startsWith('named.')) return 'named-reference'
  if (id.startsWith('leyNamed.')) return 'ley'
  if (id.startsWith('leySpellcraft') || id.startsWith('leyTool.')) return 'ley-spellcraft'
  if (id.startsWith('ley.')) return 'ley'
  if(id.startsWith('paint.'))return 'coating'
  if(id.startsWith('curio.'))return 'named-reference'
  if(topics[id])return topics[id]
  return GLOSSARY.find(e=>e.id===id)?.nameKey.startsWith('rule.')?'law-reference':'term-index'
}
export function referenceTargetForTerm(id: string): WikiTarget {
  const topic=topicForTerm(id),entry=GLOSSARY.find(e=>e.id===id)
  const definition = definitionsInArticles.get(id)
  if (definition) return definition
  if (id === 'splitter' || id === 'merger') return referenceTargetForNode(id)
  if (id==='furnace') return {id:topic,section:'recipes'}
  if (id==='wikiPreviews'||id==='sigilPreviews') return {id:topic,section:'previews'}
  if (id.startsWith('named.')) return referenceTargetForNamed(id)
  if (id.startsWith('leyNamed.')) return referenceTargetForNamed(id.slice('leyNamed.'.length),true)
  if (topic==='named-reference') return {id:topic,section:'collection'}
  if(topic==='workshop-analysis')return {id:topic,section:id==='curveContribution'?'curves':id==='core'?'cores':'quality'}
  if(id==='coreOverlap')return {id:topic,section:'counting'}
  if(topic==='law-reference'&&entry)return {id:topic,section:'rule-'+entry.nameKey.slice(5)}
  if(topic==='coating')return {id:topic,section:PAINT_LAWS.includes(id.slice(6) as typeof PAINT_LAWS[number])?'law-'+id.slice(6):'reading'}
  if (CALCULATION_TERMS.some(term => term === topic)) return {id:topic, section:'calculation'}
  const section = topicSections[topic]
  return section ? {id:topic, section} : {id:'term-index', term:id}
}
const topicSections: Record<string, string> = {
  orientation:'route', weekly:'scoring', 'upgrade-reference':'entries', solve:'gate', research:'discovery',
  'sub-transfer':'layers', album:'requirements', blueprint:'flow', 'node-reference':'recipes',
  ley:'geometry', automation:'goals', stars:'navigation', offline:'simulation', speedrun:'timing',
}
const definitionsInArticles = new Map<string, WikiTarget>()
for (const article of WIKI_ENTRIES) {
  for (const section of article.sections) {
    for (const block of section.blocks) {
      if (block.kind === 'glossary') {
        for (const term of block.ids ?? []) definitionsInArticles.set(term, { id: article.id, section: section.id, term })
      }
    }
  }
}

/** Land on the definition itself when an article includes it. */
export function definitionTargetForTerm(id: string): WikiTarget {
  if (id.startsWith('named.') || id.startsWith('leyNamed.') || id === 'splitter' || id === 'merger' ||
    topicForTerm(id) === 'law-reference' || PAINT_LAWS.some(law => id === 'paint.' + law)) return referenceTargetForTerm(id)
  return definitionsInArticles.get(id) ?? { id: 'term-index', term: id }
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
/** Keep the full first sentence so conditions, numbers and units stay together. */
export function explanationSummary(text: string): string {
  const paragraph = text.trim().split('\n', 1)[0]
  return paragraph.match(/^.*?(?:[。！？]|[.!?](?=\s|$))/)?.[0] ?? paragraph
}
