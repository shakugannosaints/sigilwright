import { lazy, Suspense } from 'react'
import { game } from '../runtime'
import { useGameChange, useUI } from '../store'

const N0Rite = lazy(() => import('./N0Rite').then(m => ({ default: m.N0Rite })))

export function InfinityTransition() {
  useGameChange(true)
  const view = useUI(s => s.view), modal = useUI(s => s.modal)
  useUI(s => s.gameNonce)
  return view !== 'title' && !modal && game.state.infinity?.n0RitePending
    ? <Suspense fallback={null}><N0Rite /></Suspense> : null
}
