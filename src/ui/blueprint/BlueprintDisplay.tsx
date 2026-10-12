import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import type { Game } from '../../core/economy/game'
import { useDisplayActive } from '../kit/DisplayActivity'
import { useGameChange, useTicker } from '../store'
import { game } from '../runtime'
import { t, useLocale } from '../../i18n'
import { blueprintPreviewKey, cachedBlueprintDisplay, type BlueprintDisplay } from './blueprintPreview'
import { blueprintPreviewsFor } from './blueprintPreviewClient'

const Context = createContext<BlueprintDisplay | undefined>(undefined)
export function useBlueprintDisplay() { return useContext(Context) ?? cachedBlueprintDisplay(game) }
export function BlueprintDisplayProvider({ g, children }: { g: Game; children: ReactNode }) {
  useLocale(); useGameChange(); useTicker(3)
  const active = useDisplayActive(), client = blueprintPreviewsFor(g)
  const key = blueprintPreviewKey(g), owner = g.state
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  const cached = cachedBlueprintDisplay(g)
  const needsWorker = !!g.state.inkWorld || !cached
  const revision = g.state.inkWorld ? JSON.stringify([Object.entries(g.state.res).map(([id, n]) => [id, n.toString()]),
    g.state.blueprint.nodes.map(n => [n.id, n.cfg?.queued])]) : 0
  useEffect(() => { client.request(active && needsWorker ? key : undefined, revision) }, [client, active, needsWorker, key, owner, revision])
  const current = client.current(key), display = current?.display ?? cached
  const error = needsWorker && current?.error
  return <Context.Provider value={display}>
    {children}
    {(!display || error) && <div className="bp-preview-status" role="status">
      {t(error ? 'analysis.failed' : 'analysis.updating')}
      {error && <button className="btn sm ghost" onClick={() => client.retry()}>{t('analysis.retry')}</button>}
    </div>}
  </Context.Provider>
}
