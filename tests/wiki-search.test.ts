import { expect, it } from 'vitest'
import { matchWikiSearch, wikiSearchRanges } from '../src/ui/codex/wikiSearch'

it('finds the precise source spans for Chinese, case and compatibility forms', () => {
  const text = '阵核、ＡＭＰ、oﬃce 和 cafe\u0301'
  const ranges = wikiSearchRanges(text, '阵核 amp office CAFÉ')
  expect(ranges.map(range => text.slice(range.start, range.end))).toEqual(['阵核', 'ＡＭＰ', 'oﬃce', 'cafe\u0301'])
})

it('merges overlapping words and locates every occurrence across UTF-16 characters', () => {
  const text = '🔥阵核重叠，阵核重叠'
  expect(wikiSearchRanges(text, '阵核 阵核重叠')).toEqual([{ start: 2, end: 6 }, { start: 7, end: 11 }])
  expect(wikiSearchRanges(text, '   ')).toEqual([])
  expect(wikiSearchRanges(text, 'absent')).toEqual([])
})

it('prefers the actual named heading over earlier mentions in prose', () => {
  const hit = matchWikiSearch([
    { text: '德萨格是地脉构型之一。' },
    { text: '德萨格构型', heading: true },
    { text: '以德萨格构型为参考的示例', concealed: true },
  ], '德萨格')
  expect(hit).toEqual({ index: 1, ranges: [{ start: 0, end: 3 }] })
})

it('prioritizes the passage with all query words and falls back to the best partial passage', () => {
  const passages = [{ text: '支撑', heading: true }, { text: '伙伴分配支撑份额。' }, { text: '其他说明' }]
  expect(matchWikiSearch(passages, '伙伴 支撑')?.index).toBe(1)
  expect(matchWikiSearch(passages, '伙伴 远方')?.index).toBe(1)
  expect(matchWikiSearch(passages, 'absent')).toBeUndefined()
  expect(matchWikiSearch(passages, '  ')).toBeUndefined()
})

it('prefers and highlights a continuous phrase over the same words scattered in prose', () => {
  const intro = { text: 'Read named sigils and curios. Another explanation.' }
  const body = { text: 'Named sigils and curios are recognized by their active geometry.' }
  const query = 'Named sigils and curios a'
  expect(matchWikiSearch([intro, body], query)).toEqual({ index: 1, ranges: [{ start: 0, end: query.length }] })
  expect(wikiSearchRanges('The ＡＭＰ figure grows.', 'amp figure')).toEqual([{ start: 4, end: 14 }])
})

it('uses visible text before solution metadata and can locate a hidden-only code hit', () => {
  const candidates = [{ text: 'sqrt(x)', concealed: true }, { text: 'sqrt(x)' }]
  expect(matchWikiSearch(candidates, 'sqrt')?.index).toBe(1)
  expect(matchWikiSearch(candidates.slice(0, 1), 'sqrt')?.index).toBe(0)
})
