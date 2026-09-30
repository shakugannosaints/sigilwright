import { useEffect } from 'react'
import type { SigilAnalysis } from '../../core/sigil/types'
import type { V2 } from '../../core/math/vec'
import { game, onGameReplaced } from '../runtime'
import { useUI } from '../store'
import { useStudio } from './studioStore'

/** A one-shot trace of the geometry behind a fresh discovery. */
export interface Reveal {
  key: number
  rules: string[]
  named: string[]
}

/** Stagger between consecutive strokes, and how long the whole trace stays. */
export const REVEAL_STEP_MS = 160
export const REVEAL_HOLD_MS = 2600

/**
 * Shapes (in drawing order, `ward` for the boundary ring) and key points that
 * make up the discovered rules and named sigils of the current analysis.
 */
export function revealTargets(a: SigilAnalysis, r: Pick<Reveal, 'rules' | 'named'>, order: readonly string[]): { shapes: string[]; points: V2[] } {
  const want = new Set<string>()
  const points: V2[] = []
  for (const id of r.rules) {
    const line = a.lines.find(l => l.rule === id)
    line?.highlight.forEach(s => want.add(s))
    if (line) points.push(...line.points)
  }
  for (const id of r.named) a.named.find(n => n.id === id)?.highlight.forEach(s => want.add(s))
  // Follow the order the player drew the shapes; the ward ring leads when involved.
  const shapes = [...(want.has('ward') ? ['ward'] : []), ...order.filter(id => want.has(id))]
  return { shapes, points: points.slice(0, 24) }
}

let seq = 1

/** While the studio is open, collect discoveries from one analysis and trace them once. */
export function useDiscoveryReveal(): void {
  useEffect(() => {
    let offs: (() => void)[] = []
    let rules: string[] = [], named: string[] = []
    let flushT = 0, clearT = 0
    const flush = () => {
      flushT = 0
      const ui = useUI.getState()
      if (ui.view !== 'studio' || ui.settings.reduceMotion || (!rules.length && !named.length)) { rules = []; named = []; return }
      const key = seq++
      useStudio.getState().set({ reveal: { key, rules, named } })
      rules = []; named = []
      window.clearTimeout(clearT)
      clearT = window.setTimeout(() => { if (useStudio.getState().reveal?.key === key) useStudio.getState().set({ reveal: undefined }) }, REVEAL_HOLD_MS)
    }
    const queue = () => { if (!flushT) flushT = window.setTimeout(flush, 60) }
    const bind = () => {
      offs.forEach(f => f())
      offs = [
        game.bus.on('rule:mastered', ({ rule, via }) => { if (via === 'explore') { rules.push(rule); queue() } }),
        game.bus.on('named:found', ({ id }) => { named.push(id); queue() }),
      ]
    }
    bind()
    const off = onGameReplaced(bind)
    return () => { offs.forEach(f => f()); off(); window.clearTimeout(flushT); window.clearTimeout(clearT) }
  }, [])
}
