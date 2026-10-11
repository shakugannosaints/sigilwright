import { afterEach, expect, it, vi } from 'vitest'
import { normalizePanels, panelPreference } from '../src/ui/kit/panelLayout'

afterEach(() => vi.unstubAllGlobals())

it('keeps the original widths with expanded panels for old settings', () => {
  expect(normalizePanels(undefined)).toEqual({})
  expect(panelPreference({}, 'blueprint.left')).toEqual({ width: 256, collapsed: false })
  expect(panelPreference({}, 'studio.right')).toEqual({ width: 300, collapsed: false })
})

it('clamps restored widths and rejects malformed or unknown panel preferences', () => {
  expect(normalizePanels({ 'blueprint.left': { width: 999, collapsed: true }, 'studio.right': { width: -1, collapsed: 'true' },
    'codex.right': { width: NaN }, 'album.right': [], unknown: { width: 100 } })).toEqual({
    'blueprint.left': { width: 440, collapsed: true }, 'studio.right': { width: 260, collapsed: false },
    'codex.right': { width: 320, collapsed: false },
  })
  expect(normalizePanels([])).toEqual({})
})

it('persists page-specific layouts without touching the game, draft or solver', async () => {
  vi.resetModules()
  const storage = new Map<string, string>()
  storage.set('sigilwright.settings.v1', JSON.stringify({ resourceOrder: ['fire', 'mana'], fontScale: 1.5 }))
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) })
  const { useUI } = await import('../src/ui/store')
  const { game } = await import('../src/ui/runtime')
  const { useStudio } = await import('../src/ui/studio/studioStore')
  const state = game.state, draft = useStudio.getState(), ui = useUI.getState()
  const analyze = vi.spyOn(game, 'analyzeDoc')
  try {
    expect(ui.settings.resourceBarCollapsed).toBe(false)
    useUI.getState().setSettings({ panels: { 'blueprint.left': { width: 330, collapsed: true }, 'studio.right': { width: 390, collapsed: false } } })
    useUI.getState().setSettings({ resourceBarCollapsed: true })
    useUI.getState().setSettings({ resourceOrder: ['mana', 'fire'] })
    const settings = JSON.parse(storage.get('sigilwright.settings.v1')!)
    expect(settings.panels).toEqual({ 'blueprint.left': { width: 330, collapsed: true }, 'studio.right': { width: 390, collapsed: false } })
    expect(settings).toMatchObject({ fontScale: 1.5, resourceOrder: ['mana', 'fire'], resourceBarCollapsed: true })
    expect(game.state).toBe(state)
    expect(useStudio.getState()).toBe(draft)
    expect(useUI.getState()).toMatchObject({ gameNonce: ui.gameNonce, studioNonce: ui.studioNonce })
    expect(analyze).not.toHaveBeenCalled()
    vi.resetModules()
    const restored = await import('../src/ui/store')
    expect(restored.useUI.getState().settings.resourceBarCollapsed).toBe(true)
  } finally { analyze.mockRestore() }
})
