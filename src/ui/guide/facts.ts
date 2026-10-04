/** Transient facts the onboarding guide listens for (e.g. `undo`, `handle`, `ack:<step>`). */
const facts = new Set<string>()
const listeners = new Set<() => void>()

export function guideFact(name: string): void {
  if (facts.has(name)) return
  facts.add(name)
  for (const l of listeners) l()
}

export const hasGuideFact = (name: string): boolean => facts.has(name)

/** Withdraw a UI fact when the corresponding temporary control disappears. */
export function clearGuideFact(name: string): void {
  if (!facts.delete(name)) return
  for (const l of listeners) l()
}

export function clearGuideFacts(): void {
  facts.clear()
  for (const l of listeners) l()
}

export function onGuideFact(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
