export interface WikiSearchCandidate { text: string; heading?: boolean; concealed?: boolean }
interface TextRange { start: number; end: number }
const normal = (text: string) => text.normalize('NFKC').toLocaleLowerCase()
const phraseFor = (query: string) => normal(query).trim().replace(/\s+/g, ' ')
const wordsFor = (query: string) => [...new Set(normal(query).trim().split(/\s+/).filter(Boolean))]

/** Keep source offsets when full-width characters, ligatures or accents normalize. */
export function wikiSearchRanges(text: string, query: string): TextRange[] {
  let indexed = ''
  const starts: number[] = [], ends: number[] = []
  for (const part of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const value = normal(part[0])
    indexed += value
    for (let i = 0; i < value.length; i++) { starts.push(part.index); ends.push(part.index + part[0].length) }
  }
  const ranges: TextRange[] = []
  const phrase = phraseFor(query)
  const terms = phrase && indexed.includes(phrase) ? [phrase] : wordsFor(query)
  for (const word of terms) {
    let at = indexed.indexOf(word)
    while (at >= 0) {
      ranges.push({ start: starts[at], end: ends[at + word.length - 1] })
      at = indexed.indexOf(word, at + word.length)
    }
  }
  ranges.sort((a, b) => a.start - b.start || a.end - b.end)
  const merged: TextRange[] = []
  for (const range of ranges) {
    const last = merged.at(-1)
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end)
    else merged.push({ ...range })
  }
  return merged
}

/** Prefer a complete term heading, then the passage containing the most words. */
export function matchWikiSearch(candidates: WikiSearchCandidate[], query: string) {
  const words = wordsFor(query)
  if (!words.length) return
  const phrase = phraseFor(query)
  let index = -1, best = 0
  candidates.forEach((candidate, i) => {
    const text = normal(candidate.text), count = words.filter(word => text.includes(word)).length
    if (!count) return
    const score = count * 100 + Number(text.trim() === phrase) * 40 + Number(text.includes(phrase)) * 30
      + Number(!!candidate.heading) * 20 + Number(!candidate.concealed)
    if (score > best) { best = score; index = i }
  })
  if (index >= 0) return { index, ranges: wikiSearchRanges(candidates[index].text, query) }
}

function textRange(element: HTMLElement, { start, end }: TextRange): Range | undefined {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let offset = 0, node: Node | null, range: Range | undefined
  while ((node = walker.nextNode())) {
    const next = offset + (node.textContent?.length ?? 0)
    if (!range && start < next) { range = document.createRange(); range.setStart(node, start - offset) }
    if (range && end <= next) { range.setEnd(node, end - offset); return range }
    offset = next
  }
}

/** Locate rendered prose without changing React-owned text or opening solution gates. */
export function focusWikiSearch(reader: HTMLElement, root: HTMLElement, query: string): (() => void) | undefined {
  const elements = [...root.querySelectorAll<HTMLElement>(
    '.wiki-article-head h1, .wiki-article-head > p, .wiki-section h2, .wiki-section h3, .wiki-section p, .wiki-section li, .wiki-section pre, .wiki-section td, .wiki-section th, [data-wiki-search-text]',
  )].filter(element => !element.closest('details:not([open])') || element.hasAttribute('data-wiki-search-text'))
  const candidates = elements.map(element => ({
    text: element.dataset.wikiSearchText ?? element.textContent ?? '',
    heading: /^H[1-3]$/.test(element.tagName), concealed: element.hasAttribute('data-wiki-search-text'),
  }))
  const match = matchWikiSearch(candidates, query)
  if (!match) return
  const source = elements[match.index], concealed = candidates[match.index].concealed
  const destination = concealed ? source.querySelector<HTMLElement>('summary') ?? source : source
  const ranges = concealed ? [] : match.ranges.flatMap(hit => { const range = textRange(source, hit); return range ? [range] : [] })
  const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined
  const highlight = typeof Highlight !== 'undefined' && ranges.length ? new Highlight(...ranges) : undefined
  if (highlight) registry?.set('wiki-search', highlight)
  const tabIndex = destination.getAttribute('tabindex')
  destination.setAttribute('tabindex', '-1')
  destination.setAttribute('data-wiki-search-hit', concealed ? 'example' : 'text')
  destination.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' })
  const rect = ranges[0]?.getBoundingClientRect() ?? destination.getBoundingClientRect(), bounds = reader.getBoundingClientRect()
  reader.scrollTop += rect.top - bounds.top - Math.min(60, bounds.height / 4)
  destination.focus({ preventScroll: true })
  return () => {
    destination.removeAttribute('data-wiki-search-hit')
    if (tabIndex === null) destination.removeAttribute('tabindex'); else destination.setAttribute('tabindex', tabIndex)
    if (highlight && registry?.get('wiki-search') === highlight) registry.delete('wiki-search')
  }
}
