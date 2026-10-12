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

interface Value { owner?: Game['state']; display?: ShellDisplay; pending: boolean; error: boolean; key: string; retry(): void }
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
  const key = shellPreviewKey(g,demand), economy = shellPreviewKey(g,'base')
  const revision = active ? shellFrame(g) : ''
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  useEffect(() => { setShellDemand(g,demand); client.request(active ? key : undefined, revision) }, [g, client, active, key, owner, revision, demand])
  const current = client.current(key)
  const previous = useRef<{owner:typeof owner;economy:string;rates:ShellDisplay['rates']}|undefined>(undefined)
  if(current?.display)previous.current={owner,economy,rates:current.display.rates}
  const display=current?.display ?? (previous.current?.owner===owner && previous.current.economy===economy ? {rates:previous.current.rates,forecasts:{}}:undefined)
  const value = { owner, display, pending: !display, error: !!current?.error || curveError, key, retry: () => { client.retry(); curves.retry() } }
  return <Context.Provider value={value}>{children}
    {active && value.error && <div className="bp-preview-status" role="status">{t('analysis.failed')} <button className="btn sm ghost" onClick={value.retry}>{t('analysis.retry')}</button></div>}
  </Context.Provider>
}
