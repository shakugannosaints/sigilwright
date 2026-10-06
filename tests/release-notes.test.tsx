import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { APP_VERSION } from '../src/ui/about'
import { ReleaseNotes } from '../src/ui/title/ReleaseNotes'
import { RELEASE_101 } from '../src/ui/title/release101'
import { RELEASE_102 } from '../src/ui/title/release102'
import { RELEASE_103 } from '../src/ui/title/release103'
import { RELEASE_104 } from '../src/ui/title/release104'
import { RELEASE_110 } from '../src/ui/title/release110'
import { RELEASE_111 } from '../src/ui/title/release111'

describe('0.1.1.1 release announcement', () => {
  it('uses four-part development versions throughout the release history', () => {
    for (const release of [RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
      expect(release.version).toMatch(/^0\.1\.\d+\.\d+$/)
      expect(release.title).toContain(release.version)
      expect(JSON.stringify(release)).not.toMatch(/(?<![\d.])1\.[01]\.\d+/)
    }
  })

  it('opens with the requested notice and digest before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(visibleText).toContain('增长率恶魔回来了！和它问个好吧！')
    for (const notice of [RELEASE_111.notice, RELEASE_111.researchNotice, RELEASE_111.saveWarning]) {
      expect(html).toContain(notice)
      expect(html.indexOf(notice)).toBeLessThan(html.indexOf('省流版'))
    }
    expect(html.match(/role="note"/g)).toHaveLength(3)
    expect(html.indexOf('省流版')).toBeLessThan(html.indexOf('章节推进与研究调整'))
    expect(html).toContain('1 / 6')
    expect(APP_VERSION).toBe(`v${RELEASE_111.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_111.version)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const release of [RELEASE_111, RELEASE_110]) for (const path of [`docs/releases/${release.version}.md`, 'CHANGELOG.md']) {
      const text = readFileSync(path, 'utf8')
      expect(text).toContain(release.intro)
      expect(text).toContain(release.notice)
      expect(text).toContain(release.researchNotice)
      expect(text).toContain(release.saveWarning)
      expect(text).toContain(release.saveNote)
      for (const section of release.sections) {
        expect(text).toContain(`### ${section.title}`)
        for (const [title, body] of section.items) expect(text).toContain(`- **${title}：**${body}`)
      }
    }
  })
})
