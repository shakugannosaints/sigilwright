/** Minimal typed event bus shared by core systems and the UI. */
export type Handler<T> = (payload: T) => void

export class EventBus<Events extends Record<string, unknown>> {
  private map = new Map<keyof Events, Set<Handler<never>>>()

  on<K extends keyof Events>(type: K, fn: Handler<Events[K]>): () => void {
    let set = this.map.get(type)
    if (!set) { set = new Set(); this.map.set(type, set) }
    set.add(fn as Handler<never>)
    return () => set!.delete(fn as Handler<never>)
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.map.get(type)
    if (!set) return
    for (const fn of [...set]) {
      try {
        ;(fn as Handler<Events[K]>)(payload)
      } catch (e) {
        console.error(`[events] handler for ${String(type)} failed`, e)
      }
    }
  }
}
