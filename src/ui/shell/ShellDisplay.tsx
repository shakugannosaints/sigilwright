import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker } from '../store'
import { useDisplayActive } from '../kit/DisplayActivity'
import { shellPreviewKey, shellFrame, type ShellDisplay } from './shellPreview'
import { shellPreviewsFor } from './shellPreviewClient'
export { shellPreviewsFor } from './shellPreviewClient'

interface Value { display?: ShellDisplay; pending: boolean; error: boolean; key: string; retry(): void }
const Context = createContext<Value | undefined>(undefined)
export function useShellDisplay(): Value {
  return useContext(Context) ?? { pending: true, error: false, key: '', retry() {} }
}
/** Shared across header, resources, panels and confirmations; no live solver fallback. */
export function ShellDisplayProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  useGameChange(); useTicker(3); const active = useDisplayActive() && enabled
  const g = game, owner = g.state, client = shellPreviewsFor(g)
  const key = shellPreviewKey(g)
  const revision = active ? shellFrame(g) : ''
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  useEffect(() => { client.request(active ? key : undefined, revision) }, [client, active, key, owner, revision])
  const current = client.current(key)
  const value = { display: current?.display, pending: !current?.display, error: !!current?.error, key, retry: () => client.retry() }
  return <Context.Provider value={value}>{children}
    {active && value.error && <div className="bp-preview-status" role="status">{t('analysis.failed')} <button className="btn sm ghost" onClick={value.retry}>{t('analysis.retry')}</button></div>}
  </Context.Provider>
}
