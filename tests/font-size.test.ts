import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())
async function load(settings?: Record<string, unknown>) {
  vi.resetModules()
  const storage = new Map<string, string>()
  if (settings) storage.set('sigilwright.settings.v1', JSON.stringify(settings))
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) })
  const { useUI, FONT_SCALES } = await import('../src/ui/store')
  return { useUI, FONT_SCALES, storage }
}

it('uses scientific notation for fresh or older settings without a notation preference', async () => {
  for (const settings of [undefined, { music: .2 }]) {
    const { useUI } = await load(settings)
    const { fmt, numberFormatNow } = await import('../src/core/math/format')
    expect(useUI.getState().settings.numberFormat).toBe('scientific')
    expect(numberFormatNow()).toBe('scientific')
    expect(fmt(12345)).toBe('1.23e4')
  }
})

it.each(['standard', 'chinese'] as const)('preserves the saved %s notation choice', async numberFormat => {
  const { useUI } = await load({ numberFormat })
  const { numberFormatNow } = await import('../src/core/math/format')
  expect(useUI.getState().settings.numberFormat).toBe(numberFormat)
  expect(numberFormatNow()).toBe(numberFormat)
})

it('adds the standard text size to existing settings without changing panel zoom or other preferences', async () => {
  const { useUI } = await load({ uiScale: 1.25, music: .2, layout: 'mobile', locale: 'en-US' })
  expect(useUI.getState().settings).toMatchObject({ fontScale: 1, uiScale: 1.25, music: .2, layout: 'mobile', locale: 'en-US' })
})

it.each([undefined, { sigilPreviews: false }, { sigilPreviews: true }])('defaults Wiki drawings to on independently of old page preferences (%j)', async settings => {
  const { useUI } = await load(settings)
  expect(useUI.getState().settings.wikiPreviews).toBe(true)
  expect(useUI.getState().settings.sigilPreviews).toBe(settings?.sigilPreviews ?? true)
})

it.each([false, true])('restores and persists the independent Wiki drawing choice %s', async wikiPreviews => {
  const { useUI, storage } = await load({ wikiPreviews, sigilPreviews: !wikiPreviews, uiScale: 1.25 })
  expect(useUI.getState().settings).toMatchObject({ wikiPreviews, sigilPreviews: !wikiPreviews, uiScale: 1.25 })
  useUI.getState().setSettings({ wikiPreviews: !wikiPreviews })
  expect(JSON.parse(storage.get('sigilwright.settings.v1')!)).toMatchObject({ wikiPreviews: !wikiPreviews, sigilPreviews: !wikiPreviews, uiScale: 1.25 })
})

it('restores local reading sizes without changing the font, canvas or interface preferences', async () => {
  const { useUI, storage } = await load({ fontScale: 1.3, uiScale: 1.25, readingZoom: { 'page.library': 1.5, 'panel.codex.right': 999 } })
  expect(useUI.getState().settings).toMatchObject({ fontScale: 1.3, uiScale: 1.25, readingZoom: { 'page.library': 1.5, 'panel.codex.right': 1.75 } })
  useUI.getState().setSettings({ readingZoom: { 'page.library': 1.1 } })
  expect(JSON.parse(storage.get('sigilwright.settings.v1')!).readingZoom).toEqual({ 'page.library': 1.1 })
})

it.each([1, 1.15, 1.3, 1.5])('restores saved text size %s', async fontScale => {
  const { useUI } = await load({ fontScale })
  expect(useUI.getState().settings.fontScale).toBe(fontScale)
})

it.each([0, -1, 2, '1.5', null, [1.3], {}])('rejects an invalid saved text size (%j)', async fontScale => {
  const { useUI } = await load({ fontScale })
  expect(useUI.getState().settings.fontScale).toBe(1)
})

it('persists text size without changing the game, draft, geometry or panel zoom', async () => {
  const { useUI, FONT_SCALES, storage } = await load({ uiScale: 1.1 })
  const { game } = await import('../src/ui/runtime')
  const { useStudio } = await import('../src/ui/studio/studioStore')
  const state = game.state, ui = useUI.getState(), draft = useStudio.getState()
  const analyze = vi.spyOn(game, 'analyzeDoc')
  for (const fontScale of FONT_SCALES) {
    useUI.getState().setSettings({ fontScale })
    expect(JSON.parse(storage.get('sigilwright.settings.v1')!)).toMatchObject({ fontScale, uiScale: 1.1 })
    expect(useUI.getState().gameNonce).toBe(ui.gameNonce)
    expect(useUI.getState().studioNonce).toBe(ui.studioNonce)
    expect(game.state).toBe(state)
    expect(useStudio.getState()).toBe(draft)
  }
  expect(analyze).not.toHaveBeenCalled()
  analyze.mockRestore()
})
