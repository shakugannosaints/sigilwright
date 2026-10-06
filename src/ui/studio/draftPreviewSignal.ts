import type { Game } from '../../core/economy/game'

/** Notify readers of an accepted preview without emitting simulation events. */
class DraftPreviewSignal {
  private revision = 0
  private listeners = new Set<() => void>()
  snapshot = () => this.revision
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  publish() { this.revision++; for (const listener of this.listeners) listener() }
}

const signals = new WeakMap<Game, DraftPreviewSignal>()
export function draftPreviewSignal(g: Game) {
  let signal = signals.get(g)
  if (!signal) { signal = new DraftPreviewSignal(); signals.set(g, signal) }
  return signal
}
