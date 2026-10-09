/** Display preferences only: widths are unzoomed CSS pixels. */
export const PANEL_DEFAULTS = {
  'blueprint.left': { width: 256, min: 220, max: 440 },
  'blueprint.right': { width: 300, min: 260, max: 480 },
  'studio.left': { width: 44, min: 44, max: 44 },
  'studio.right': { width: 300, min: 260, max: 480 },
  'codex.right': { width: 320, min: 280, max: 480 },
  'ley.right': { width: 300, min: 260, max: 480 },
  'album.right': { width: 310, min: 280, max: 480 },
  'stars.right': { width: 280, min: 260, max: 440 },
} as const
export type PanelId = keyof typeof PANEL_DEFAULTS
export interface PanelPreference { width: number; collapsed: boolean }
export type PanelPreferences = Partial<Record<PanelId, PanelPreference>>

export function panelPreference(saved: PanelPreferences, id: PanelId): PanelPreference {
  const spec = PANEL_DEFAULTS[id], value = saved[id]
  return { width: typeof value?.width === 'number' && Number.isFinite(value.width)
    ? Math.round(Math.max(spec.min, Math.min(spec.max, value.width))) : spec.width,
    collapsed: value?.collapsed === true }
}
export function normalizePanels(raw: unknown): PanelPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const result: PanelPreferences = {}
  for (const id of Object.keys(PANEL_DEFAULTS) as PanelId[]) {
    const value = (raw as Record<string, unknown>)[id]
    if (value && typeof value === 'object' && !Array.isArray(value)) result[id] = panelPreference(raw as PanelPreferences, id)
  }
  return result
}
