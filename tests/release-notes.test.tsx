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
import { RELEASE_112 } from '../src/ui/title/release112'

describe('0.1.1.2 release announcement', () => {
  it('uses four-part development versions throughout the release history', () => {
    for (const release of [RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
      expect(release.version).toMatch(/^0\.1\.\d+\.\d+$/)
      expect(release.title).toContain(release.version)
      expect(JSON.stringify(release)).not.toMatch(/(?<![\d.])1\.[01]\.\d+/)
    }
  })

  it('opens with the requested notice and digest before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(visibleText).toContain('增幅阵将自己的一部分威能还给了宇宙……宇宙也降低了它提出的要求。')
    expect(html).toContain(RELEASE_112.notice)
    expect(html.indexOf(RELEASE_112.notice)).toBeLessThan(html.indexOf('省流版'))
    expect(html.match(/role="note"/g)).toHaveLength(1)
    expect(html).toContain('aria-label="测试版本说明"')
    for (const label of ['提前发布说明', '重复研究说明', '旧存档与阵图备份提醒']) expect(html).not.toContain(`aria-label="${label}"`)
    expect(html.indexOf('省流版')).toBeLessThan(html.indexOf('增幅与研究调整'))
    expect(html).toContain('1 / 7')
    expect(APP_VERSION).toBe(`v${RELEASE_112.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_112.version)
    expect(RELEASE_112.version.split('.').slice(0, -1)).toEqual(RELEASE_111.version.split('.').slice(0, -1))
    expect(Number(RELEASE_112.version.split('.').at(-1))).toBe(Number(RELEASE_111.version.split('.').at(-1)) + 1)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const release of [RELEASE_112, RELEASE_111, RELEASE_110]) for (const path of [`docs/releases/${release.version}.md`, 'CHANGELOG.md']) {
      const text = readFileSync(path, 'utf8')
      expect(text).toContain(release.intro)
      expect(text).toContain(release.notice)
      if ('researchNotice' in release) expect(text).toContain(release.researchNotice)
      if ('saveWarning' in release) expect(text).toContain(release.saveWarning)
      expect(text).toContain(release.saveNote)
      for (const section of release.sections) {
        expect(text).toContain(`### ${section.title}`)
        for (const [title, body] of section.items) expect(text).toContain(`- **${title}：**${body}`)
      }
    }
  })
})
