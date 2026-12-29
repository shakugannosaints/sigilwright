import { describe, expect, it } from 'vitest'
import { steamLocale } from '../desktop/locale.cjs'

describe('Steam language selection', () => {
  it.each([
    ['schinese', 'zh-CN'], ['tchinese', 'zh-CN'], ['english', 'en-US'],
    ['japanese', 'ja-JP'], ['russian', 'ru-RU'],
  ])('uses the per-game language %s before the Steam UI', (gameLanguage, expected) => {
    expect(steamLocale({ gameLanguage, uiLanguage: 'japanese' })).toBe(expected)
  })

  it('uses the Steam UI when the game language is unavailable', () => {
    expect(steamLocale({ gameLanguage: '', uiLanguage: 'japanese' })).toBe('ja-JP')
    expect(steamLocale({ uiLanguage: 'russian' })).toBe('ru-RU')
    expect(steamLocale({ uiLanguage: 'german' })).toBe('en-US')
  })

  it('leaves the existing locale alone if neither language is known', () => {
    expect(steamLocale({ gameLanguage: '', uiLanguage: '' })).toBeUndefined()
    expect(steamLocale({})).toBeUndefined()
  })
})
