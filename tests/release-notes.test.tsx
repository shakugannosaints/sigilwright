import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { APP_VERSION } from '../src/ui/about'
import { ReleaseNotes } from '../src/ui/title/ReleaseNotes'
import { RELEASE_110 } from '../src/ui/title/release110'

describe('1.1.0 release announcement', () => {
  it('opens with the requested notice and digest before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(visibleText).toContain(RELEASE_110.intro)
    expect(html).toContain(RELEASE_110.notice)
    expect(html).toContain(RELEASE_110.researchNotice)
    expect(html.indexOf(RELEASE_110.researchNotice)).toBeLessThan(html.indexOf('省流版'))
    expect(html).toContain(RELEASE_110.saveWarning)
    expect(html.indexOf(RELEASE_110.saveWarning)).toBeLessThan(html.indexOf('省流版'))
    expect(html.indexOf(RELEASE_110.notice)).toBeLessThan(html.indexOf('省流版'))
    expect(html.indexOf('省流版')).toBeLessThan(html.indexOf('性能与存档'))
    expect(html).toContain('1 / 5')
    expect(APP_VERSION).toBe(`v${RELEASE_110.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_110.version)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const path of ['docs/releases/1.1.0.md', 'CHANGELOG.md']) {
      const text = readFileSync(path, 'utf8')
      expect(text).toContain(RELEASE_110.intro)
      expect(text).toContain(RELEASE_110.notice)
      expect(text).toContain(RELEASE_110.researchNotice)
      expect(text).toContain(RELEASE_110.saveWarning)
      expect(text).toContain(RELEASE_110.saveNote)
      for (const section of RELEASE_110.sections) {
        expect(text).toContain(`### ${section.title}`)
        for (const [title, body] of section.items) expect(text).toContain(`- **${title}：**${body}`)
      }
    }
  })
})
