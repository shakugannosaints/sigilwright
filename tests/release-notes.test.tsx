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
import { RELEASE_113 } from '../src/ui/title/release113'
import { RELEASE_114 } from '../src/ui/title/release114'
import { RELEASE_115 } from '../src/ui/title/release115'
import { setLocale } from '../src/i18n'
import { localizeReleaseText } from '../src/ui/title/releaseText'

describe('0.1.1.5 release announcement', () => {
  it('does not advertise the withdrawn boundary and infinity content', () => {
    const current = [JSON.stringify(RELEASE_115), readFileSync('docs/releases/0.1.1.5.md', 'utf8'),
      readFileSync('CHANGELOG.md', 'utf8').split('## 0.1.1.4')[0]]
    for (const text of current) expect(text).not.toMatch(/毕业后续|边界研究|无穷|ℵ/)
  })

  it('uses four-part development versions throughout the release history', () => {
    for (const release of [RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
      expect(release.version).toMatch(/^0\.1\.\d+\.\d+$/)
      expect(release.title).toContain(release.version)
      expect(JSON.stringify(release)).not.toMatch(/(?<![\d.])1\.[01]\.\d+/)
    }
  })

  it('opens with the requested notice and digest before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(RELEASE_115.intro).toBe('子法阵迎来了一次削弱！别担心，它还是很强——而且不用它你也可以成为一名好法师。')
    expect(visibleText).toContain(RELEASE_115.intro)
    expect(RELEASE_115.notice).toBe(RELEASE_114.notice)
    expect(RELEASE_115.noticeTitle).toBe(RELEASE_114.noticeTitle)
    expect(html).toContain(RELEASE_115.notice)
    expect(html.indexOf(RELEASE_115.notice)).toBeLessThan(html.indexOf('省流版'))
    expect(html.match(/role="note"/g)).toHaveLength(1)
    expect(html).not.toContain('release-save-note')
    expect(html).toContain('aria-label="测试版本说明"')
    for (const label of ['提前发布说明', '重复研究说明', '旧存档与阵图备份提醒']) expect(html).not.toContain(`aria-label="${label}"`)
    expect(html.indexOf('省流版')).toBeLessThan(html.indexOf('阵核重叠与产出'))
    expect(html).toContain('1 / 10')
    expect(APP_VERSION).toBe(`v${RELEASE_115.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_115.version)
    expect(RELEASE_115.version.split('.').slice(0, -1)).toEqual(RELEASE_114.version.split('.').slice(0, -1))
    expect(Number(RELEASE_115.version.split('.').at(-1))).toBe(Number(RELEASE_114.version.split('.').at(-1)) + 1)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const release of [RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110]) for (const path of [`docs/releases/${release.version}.md`, 'CHANGELOG.md']) {
      const text = readFileSync(path, 'utf8')
      expect(text).toContain(release.intro)
      expect(text).toContain(release.notice)
      if ('researchNotice' in release) expect(text).toContain(release.researchNotice)
      if ('saveWarning' in release) expect(text).toContain(release.saveWarning)
      if ('saveNote' in release) expect(text).toContain(release.saveNote)
      for (const section of release.sections) {
        expect(text).toContain(`### ${section.title}`)
        for (const [title, body] of section.items) expect(text).toContain(`- **${title}：**${body}`)
      }
    }
  })

  it('localizes the entire latest announcement and preserves the inherited notice', () => {
    setLocale('en-US')
    try {
      const prose = [RELEASE_115.title, RELEASE_115.intro, RELEASE_115.noticeTitle, RELEASE_115.notice,
        ...RELEASE_115.tags, ...RELEASE_115.sections.flatMap(s => [s.title, ...s.items.flat()])]
      for (const value of prose) expect(localizeReleaseText(value), value).not.toMatch(/\p{Script=Han}/u)
      const html = renderToStaticMarkup(<ReleaseNotes />)
      expect(html).toContain(localizeReleaseText(RELEASE_114.notice))
      expect(html.match(/role="note"/g)).toHaveLength(1)
      expect(html).not.toMatch(/\p{Script=Han}/u)
    } finally { setLocale('zh-CN') }
  })
})
