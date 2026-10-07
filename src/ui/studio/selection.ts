import { dist, type V2 } from '../../core/math/vec'

export type SelectionMode = 'replace' | 'add' | 'subtract'
export const selectionMode = (keys: { shiftKey: boolean; altKey: boolean }): SelectionMode =>
  keys.altKey ? 'subtract' : keys.shiftKey ? 'add' : 'replace'
export function combineSelection(current: string[], hits: string[], mode: SelectionMode): string[] {
  return mode === 'subtract' ? current.filter(id => !hits.includes(id))
    : mode === 'add' ? [...new Set([...current, ...hits])] : hits
}

/** Overlapping hit areas must not hide the handle closest to the pointer. */
export function nearestHandle<T extends { p: V2 }>(handles: readonly T[], pointer: V2, radius: number): T | undefined {
  let best: T | undefined, distance = radius
  for (const handle of handles) {
    const d = dist(pointer, handle.p)
    if (d <= radius && (!best || d < distance)) { best = handle; distance = d }
  }
  return best
}
