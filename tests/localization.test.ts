import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import zh from '../src/i18n/zh-CN.json'
import en from '../src/i18n/en-US.json'
import ja from '../src/i18n/ja-JP.json'
import ru from '../src/i18n/ru-RU.json'
import { fmtDuration, getLocale, localizeText, normalizeLocale, setLocale, setTextVariant, t, listSeparator } from '../src/i18n'
import * as catalogs from '../src/i18n/extendedCatalogs'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { R } from '../src/core/registry'
import { game } from '../src/ui/runtime'
import { changeLanguage, useUI } from '../src/ui/store'
import { useStudio } from '../src/ui/studio/studioStore'

afterEach(() => { setLocale('zh-CN'); setTextVariant(null); vi.unstubAllGlobals() })

it('uses curly double quotes in built-in Chinese copy', () => {
  for (const [key, value] of Object.entries(zh)) {
    expect(value, key).not.toMatch(/[\u300c-\u300f\uff62\uff63]/u)
  }
})

describe('game localization', () => {
  it('formats dynamic lists in the selected language', () => {
    for (const locale of ['zh-CN', 'en-US', 'ja-JP', 'ru-RU'] as const) {
      setLocale(locale)
      expect([].join(listSeparator())).toBe('')
      expect(['A'].join(listSeparator())).toBe('A')
      expect(['A', 'B', 'C'].join(listSeparator())).toBe(locale === 'zh-CN' || locale === 'ja-JP' ? 'A、B、C' : 'A, B, C')
    }
  })
  it('keeps resource and geometry concepts distinct in tooltip matching', () => {
    for (const locale of ['zh-CN', 'en-US'] as const) {
      setLocale(locale)
      const aliases = GLOSSARY.flatMap(e => e.aliases.map(a => a.toLowerCase()))
      expect(new Set(aliases).size, locale).toBe(aliases.length)
      const resources = ['res.dust', 'res.stardust', 'res.aether'].map(key => t(key))
      expect(new Set(resources).size).toBe(3)
      expect(glossaryParts(resources.join('; ')).filter(p => p.entry).map(p => p.entry!.id)).toEqual(['dust', 'stardust', 'aether'])
    }
  })
  it.each([['en-US', en], ['ja-JP', ja], ['ru-RU', ru]] as const)('matches the catalogue and parameter contracts for %s', (locale, catalog) => {
    expect(Object.keys(catalog).sort()).toEqual(Object.keys(zh).sort())
    const messages = catalog as Record<string, string>
    for (const [key, value] of Object.entries(zh)) {
      expect(messages[key].trim(), key).not.toBe('')
      if (locale === 'en-US') expect(messages[key], key).not.toMatch(/\p{Script=Han}/u)
      const params = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort()
      expect(params(messages[key]), key).toEqual(params(value))
    }
  })
  it('keeps legacy defaults, nested labels and touch variants', () => {
    expect(normalizeLocale(undefined)).toBe('zh-CN')
    expect(normalizeLocale('fr')).toBe('zh-CN')
    expect(normalizeLocale('constructor')).toBe('zh-CN')
    expect(normalizeLocale('en-US')).toBe('en-US')
    setLocale('en-US')
    expect(t('game.title')).toBe(en['game.title'])
    const key = Object.keys(zh).find(k => k.endsWith('.m'))!
    setTextVariant('m')
    expect(t(key.slice(0, -2))).toBe((en as Record<string, string>)[key])
    setTextVariant(null)
    expect(t('ui.text.07f6ff197c', { p0: 'game.title' })).toBe(`Update ${en['game.title']} details`)
    expect(localizeText('更新公告')).toBe('Release notes')
    expect(fmtDuration(3_661_000)).toBe('1 h 1 min')
    expect(fmtDuration(61_000)).toBe('1 min 1 s')
    for (const p of R.projects.all()) {
      expect(localizeText(p.title), p.id).not.toMatch(/\p{Script=Han}/u)
      expect(localizeText(p.description), p.id).not.toMatch(/\p{Script=Han}/u)
    }
    setLocale('zh-CN')
    expect(localizeText('更新公告')).toBe('更新公告')
    expect(fmtDuration(61_000)).toBe('1 分 1 秒')
  })
  it('updates glossary definitions and matches English phrases at word boundaries', () => {
    setLocale('en-US')
    for (const entry of GLOSSARY) {
      expect(entry.name, entry.id).not.toMatch(/\p{Script=Han}/u)
      expect(entry.body, entry.id).not.toMatch(/\p{Script=Han}/u)
    }
    for (const def of [...R.rules.all(), ...R.resources.all()]) {
      expect(GLOSSARY.some(e => e.aliases.some(a => a.toLowerCase() === t(def.nameKey).toLowerCase())), def.id).toBe(true)
    }
    const text = 'AMPLIFIER throughput; amplifiers; temperature; T = 20.'
    const parts = glossaryParts(text)
    expect(parts.map(p => p.text).join('')).toBe(text)
    expect(parts.filter(p => p.entry).map(p => p.entry!.id)).toEqual(['amplifier', 'throughput', 'throughput'])
    expect(glossaryParts('Amplifier', ['amplifier']).every(p => !p.entry)).toBe(true)
    setLocale('zh-CN')
    expect(glossaryParts('重铸与星尘').filter(p => p.entry).map(p => p.entry!.id)).toEqual(['reforge', 'stardust'])
    expect(glossaryParts(text).some(p => p.entry?.id === 'amplifier')).toBe(false)
  })
  it.each([
    ['en-US', '1 min 1 s'], ['ja-JP', '1分1秒'], ['ru-RU', '1 мин 1 с'],
  ] as const)('switches to %s independently of saves, drafts and solver state', async (locale, duration) => {
    await catalogs.loadExtendedCatalog(locale)
    const entries = new Map<string, string>()
    vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => entries.set(k, v) })
    const state = game.state, draft = useStudio.getState(), ui = useUI.getState()
    const analyze = vi.spyOn(game, 'analyzeDoc')
    try {
      useUI.getState().setSettings({ locale })
      expect(getLocale()).toBe(locale)
      expect(JSON.parse(entries.get('sigilwright.settings.v1')!).locale).toBe(locale)
      expect(fmtDuration(61_000)).toBe(duration)
      expect(game.state).toBe(state)
      expect(useStudio.getState()).toBe(draft)
      expect(useUI.getState().gameNonce).toBe(ui.gameNonce)
      expect(useUI.getState().studioNonce).toBe(ui.studioNonce)
      expect(analyze).not.toHaveBeenCalled()
    } finally { useUI.setState({ settings: ui.settings }); analyze.mockRestore() }
  })

  it('keeps the newest language choice and settings updates made while catalogs load', async () => {
    const settings = useUI.getState().settings
    const entries = new Map<string, string>()
    let finishJapanese!: () => void, finishRussian!: () => void
    const first = new Promise<void>(resolve => { finishJapanese = resolve })
    const second = new Promise<void>(resolve => { finishRussian = resolve })
    const loader = vi.spyOn(catalogs, 'loadExtendedCatalog').mockImplementation(locale => locale === 'ja-JP' ? first : second)
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => entries.set(key, value) })
    try {
      const japanese = changeLanguage('ja-JP')
      useUI.getState().setSettings({ fontScale: 1.3 })
      const russian = changeLanguage('ru-RU')
      expect(getLocale()).toBe(settings.locale)
      finishRussian()
      await russian
      finishJapanese()
      await japanese
      expect(getLocale()).toBe('ru-RU')
      expect(JSON.parse(entries.get('sigilwright.settings.v1')!)).toMatchObject({ locale: 'ru-RU', fontScale: 1.3 })
    } finally {
      loader.mockRestore()
      useUI.setState({ settings })
    }
  })
})
