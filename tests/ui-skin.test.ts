import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it, vi } from 'vitest'
import { normalizeSkin, SETTINGS_KEY, SKINS } from '../src/ui/skin'
import { studioColor } from '../src/ui/sigil/appearance'

const html = readFileSync('index.html', 'utf8')
const boot = html.match(/<script id="skin-before-paint">([\s\S]*?)<\/script>/)![1]

it.each([
  [{}, 'ja-JP'],
  [{ locale: 'ru-RU' }, 'ru-RU'],
  [{ locale: 'en-US', followSteamLanguage: true }, 'ja-JP'],
] as const)('applies the Steam language preference before first paint with %j', (settings, expected) => {
  const root = { lang: 'zh-CN' }
  runInNewContext(boot, {
    sigilwrightDesktop: { steamLocale: 'ja-JP' },
    navigator: { language: 'zh-CN' },
    document: { documentElement: root },
    localStorage: { getItem: () => JSON.stringify(settings) },
  })
  expect(root.lang).toBe(expected)
})

it('restores the same skin before the module or its stylesheet is available', () => {
  for (const value of [undefined, ...SKINS, 'unknown', '__proto__', null, 1]) {
    const root = { dataset: {} as { skin?: string } }
    runInNewContext(boot, {
      navigator: { language: 'zh-CN' },
      document: { documentElement:root, querySelector:() => ({}) },
      localStorage: { getItem:(key: string) => key === SETTINGS_KEY ? JSON.stringify({skin:value}) : null },
      getComputedStyle:() => ({ getPropertyValue:() => '' }),
    })
    expect(root.dataset.skin ?? 'default').toBe(normalizeSkin(value))
  }
})

it('leaves the initial default paper available with incomplete or inaccessible storage', () => {
  for (const getItem of [() => '{', () => 'null', () => { throw new DOMException('blocked','SecurityError') }]) {
    const root = { dataset:{} }
    expect(() => runInNewContext(boot, { document:{ documentElement:root }, localStorage:{ getItem } })).not.toThrow()
    expect(root.dataset).toEqual({})
  }
})

it('resolves plate and selection ink separately while retaining the drawing pigments', () => {
  const values = new Map([['--gold','#111111'], ['--ley','#222222'], ['--fire','#e48b62']])
  const css = { getPropertyValue:(key: string) => values.get(key) ?? '' } as CSSStyleDeclaration
  expect(studioColor(css,'--gold')).toBe('#111111')
  values.set('--skin-draw','#333333'); values.set('--skin-select','#444444')
  expect(['--gold','--ley','--fire'].map(token => studioColor(css,token))).toEqual(['#333333','#444444','#e48b62'])
})

afterEach(() => vi.unstubAllGlobals())
it('applies a skin for this session when the device cannot persist the preference', async () => {
  vi.stubGlobal('localStorage', { getItem:() => null, setItem:() => { throw new DOMException('full','QuotaExceededError') } })
  const { useUI } = await import('../src/ui/store')
  const root = { dataset:{} as {skin?:string} }
  vi.stubGlobal('window', { setTimeout:() => 0 })
  vi.stubGlobal('document', { documentElement:root, querySelector:() => null })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue:() => '' }))
  useUI.getState().setSettings({skin:'obsidian'})
  expect(root.dataset.skin).toBe('obsidian')
  expect(useUI.getState().settings.skin).toBe('obsidian')
  expect(useUI.getState().toasts.at(-1)?.titleKey).toBe('settings.deviceWriteFailed')
})
