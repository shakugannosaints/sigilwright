import { create } from 'zustand'
import type { ReactNode } from 'react'
import { useUI } from '../store'

export interface WikiTarget { id: string; term?: string }
export interface WikiDetail { title: ReactNode; content: ReactNode; related?: string[] }
const topics: Record<string, string> = {
  studio:'dimension',boundarySphere:'dimension',sphereDomain:'dimension',workPlane:'dimension',spatialCircle:'dimension',geometricConfluence:'dimension',dimension:'dimension',fusion3:'dimension',fireWind:'dimension',earthWater:'dimension',fireEarthWater:'dimension',fireEarthWind:'dimension',fireWaterWind:'dimension',earthWaterWind:'dimension',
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
  return id.startsWith('core.space.')||id.startsWith('st.space.')?'dimension':id.startsWith('curio.') ? 'trial' : topics[id] ?? 'geometry'
}
/** Ephemeral reading context, never written to a game save or display preferences. */
export const useWikiReference = create<{ target?: WikiTarget; detail?: WikiDetail; nonce: number }>(() => ({ nonce: 0 }))
export function openWiki(target: WikiTarget, detail?: WikiDetail) {
  useWikiReference.setState(s => ({ target, detail: target.id === 'context' ? detail : s.detail, nonce: s.nonce + 1 }))
  useUI.getState().setModal(null)
  useUI.getState().focusCodex(`wiki:${target.id}`)
}
useUI.subscribe((state, previous) => {
  if (state.gameNonce !== previous.gameNonce) useWikiReference.setState({ target: undefined, detail: undefined })
})
/** A complete first sentence, capped at a word boundary for unusually long definitions. */
export function explanationSummary(text: string): string {
  const first = text.trim().split(/\n/)[0].match(/^.*?[。！？]|^.*?[.!?](?=\s|$)/)?.[0] ?? text.trim().split(/\n/)[0]
  if (first.length <= 180) return first
  const prefix = first.slice(0, 170), space = prefix.lastIndexOf(' ')
  return `${space > 100 ? prefix.slice(0, space) : prefix}…`
}
