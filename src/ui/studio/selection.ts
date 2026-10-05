export type SelectionMode = 'replace' | 'add' | 'subtract'
export const selectionMode = (keys: { shiftKey: boolean; altKey: boolean }): SelectionMode =>
  keys.altKey ? 'subtract' : keys.shiftKey ? 'add' : 'replace'
export function combineSelection(current: string[], hits: string[], mode: SelectionMode): string[] {
  return mode === 'subtract' ? current.filter(id => !hits.includes(id))
    : mode === 'add' ? [...new Set([...current, ...hits])] : hits
}
