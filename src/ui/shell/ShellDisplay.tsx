import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { t } from '../../i18n'
import { game } from '../runtime'
import type { Game } from '../../core/economy/game'
import { useGameChange, useTicker, useUI } from '../store'
import { useDisplayActive } from '../kit/DisplayActivity'
import { shellFrame, shellPreviewKey, type ShellDisplay, type ShellDemand } from './shellPreview'
import { shellPreviewsFor, setShellDemand } from './shellPreviewClient'
import { curveScoresFor } from '../stars/curveScores'
export { shellPreviewsFor } from './shellPreviewClient'

interface Value { owner?: Game['state']; display?: ShellDisplay; resourceRates?: ShellDisplay['rates']; pending: boolean; error: boolean; key: string; retry(): void }
const Context = createContext<Value | undefined>(undefined)
export function useShellDisplay(): Value {
  return useContext(Context) ?? { pending: true, error: false, key: '', retry() {} }
}
/** Shared across header, resources, panels and confirmations; no live solver fallback. */
export function ShellDisplayProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  useGameChange(); useTicker(3); const active = useDisplayActive() && enabled
  const g = game, owner = g.state, client = shellPreviewsFor(g)
  const view = useUI(s=>s.view), modal = useUI(s=>s.modal)
  const demand: ShellDemand = modal?.kind==='confirm' && modal.prestige ? modal.prestige : view==='stars' ? 'full' : 'base'
  const curves = curveScoresFor(g)
  const curveError = useSyncExternalStore(curves.subscribe, () => curves.error, () => false)
  // A disabled title/loading shell must not build gameplay contexts on the UI thread.
  const key = active ? shellPreviewKey(g,demand) : '', economy = active ? shellPreviewKey(g,'base') : ''
  const revision = active ? shellFrame(g) : ''
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  useEffect(() => { setShellDemand(g,demand); client.request(active ? key : undefined, revision) }, [g, client, active, key, owner, revision, demand])
  const current = active ? client.current(key) : undefined
  const previous = useRef<{game:Game;owner:typeof owner;economy:string;rates:ShellDisplay['rates']}|undefined>(undefined)
  // Online ticks may already be producing while the worker is still preparing a new snapshot.
  const rates = active ? g.peekProductionRates() ?? current?.display?.rates : undefined
  if (rates) previous.current = { game: g, owner, economy, rates }
  const display=current?.display ?? (active && previous.current?.owner===owner && previous.current.economy===economy ? {rates:previous.current.rates,forecasts:{}}:undefined)
  // Only the resource strip may retain a settled rate across reforge/edit refreshes.
  // Forecasts and action eligibility still require the current semantic context.
  // A different Game is a different save and must never inherit these rates.
  const resourceRates = rates ?? (previous.current?.game === g ? previous.current.rates : undefined)
  const value = { owner, display, resourceRates, pending: !display, error: !!current?.error || curveError, key, retry: () => { client.retry(); curves.retry() } }
  return <Context.Provider value={value}>{children}
    {active && value.error && <div className="bp-preview-status" role="status">{t('analysis.failed')} <button className="btn sm ghost" onClick={value.retry}>{t('analysis.retry')}</button></div>}
  </Context.Provider>
}
