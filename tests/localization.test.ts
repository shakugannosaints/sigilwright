import { afterEach, describe, expect, it, vi } from 'vitest'
import '../src/content'
import zh from '../src/i18n/zh-CN.json'
import en from '../src/i18n/en-US.json'
import { fmtDuration, getLocale, localizeText, normalizeLocale, setLocale, setTextVariant, t } from '../src/i18n'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { R } from '../src/core/registry'
import { game } from '../src/ui/runtime'
import { useUI } from '../src/ui/store'
import { useStudio } from '../src/ui/studio/studioStore'

afterEach(() => { setLocale('zh-CN'); setTextVariant(null); vi.unstubAllGlobals() })

describe('English localization', () => {
  it('translates the complete catalogue with identical parameter contracts', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    const english = en as Record<string, string>
    for (const [key, value] of Object.entries(zh)) {
      expect(english[key].trim(), key).not.toBe('')
      expect(english[key], key).not.toMatch(/\p{Script=Han}/u)
      const params = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort()
      expect(params(english[key]), key).toEqual(params(value))
    }
  })
  it('keeps legacy defaults, nested labels and touch variants', () => {
    expect(normalizeLocale(undefined)).toBe('zh-CN')
    expect(normalizeLocale('fr')).toBe('zh-CN')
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
  it('persists language independently of saves, drafts and solver state', () => {
    const entries = new Map<string, string>()
    vi.stubGlobal('localStorage', { setItem: (k: string, v: string) => entries.set(k, v) })
    const state = game.state, draft = useStudio.getState(), ui = useUI.getState()
    const analyze = vi.spyOn(game, 'analyzeDoc')
    try {
      useUI.getState().setSettings({ locale: 'en-US' })
      expect(getLocale()).toBe('en-US')
      expect(JSON.parse(entries.get('sigilwright.settings.v1')!).locale).toBe('en-US')
      expect(game.state).toBe(state)
      expect(useStudio.getState()).toBe(draft)
      expect(useUI.getState().gameNonce).toBe(ui.gameNonce)
      expect(useUI.getState().studioNonce).toBe(ui.studioNonce)
      expect(analyze).not.toHaveBeenCalled()
    } finally { useUI.setState({ settings: ui.settings }); analyze.mockRestore() }
  })
})
