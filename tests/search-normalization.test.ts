import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { setLocale } from '../src/i18n'
import { searchItems } from '../src/ui/kit/PageSearch'
import { searchWiki } from '../src/ui/codex/wikiText'
import { matchWikiSearch, wikiSearchRanges } from '../src/ui/codex/wikiSearch'

afterEach(() => { vi.restoreAllMocks(); setLocale('zh-CN') })
const turkishHost = () => {
  const native = String.prototype.toLocaleLowerCase
  return vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function(this: string, ...args: Parameters<typeof native>) {
    return native.call(this, args[0] ?? 'tr')
  })
}

it('uses the same English search results under Turkish host casing', () => {
  setLocale('en-US')
  const queries = ['SIGIL', 'insight', 'INSCRIPTION', 'INDIGO']
  const expected = queries.map(query => searchWiki(query).map(entry => entry.id))
  turkishHost()
  expect(queries.map(query => searchWiki(query).map(entry => entry.id))).toEqual(expected)
  const item = { id: 'sigil', label: 'SIGIL INSCRIPTION', select: () => undefined }
  expect(searchItems([item], 'sigil inscription')).toEqual([item])
})

it('keeps source offsets and passage selection independent of the host locale', () => {
  turkishHost()
  expect(wikiSearchRanges('ＳＩＧＩＬ INSCRIPTION', 'sigil inscription')).toEqual([{ start: 0, end: 17 }])
  expect(matchWikiSearch([{ text: 'SIGIL INSCRIPTION', heading: true }], 'sigil inscription')).toEqual({ index: 0, ranges: [{ start: 0, end: 17 }] })
})
