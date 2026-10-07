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

describe('0.1.1.3 release announcement', () => {
  it('does not advertise the withdrawn boundary and infinity content', () => {
    const current = [JSON.stringify(RELEASE_113), readFileSync('docs/releases/0.1.1.3.md', 'utf8'),
      readFileSync('CHANGELOG.md', 'utf8').split('## 0.1.1.2')[0]]
    for (const text of current) expect(text).not.toMatch(/毕业后续|边界研究|无穷|ℵ/)
  })

  it('uses four-part development versions throughout the release history', () => {
    for (const release of [RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
      expect(release.version).toMatch(/^0\.1\.\d+\.\d+$/)
      expect(release.title).toContain(release.version)
      expect(JSON.stringify(release)).not.toMatch(/(?<![\d.])1\.[01]\.\d+/)
    }
  })

  it('opens with the requested notice and digest before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(visibleText).toContain(RELEASE_113.intro)
    expect(RELEASE_113.notice).toBe(RELEASE_112.notice)
    expect(RELEASE_113.noticeTitle).toBe(RELEASE_112.noticeTitle)
    expect(html).toContain(RELEASE_113.notice)
    expect(html.indexOf(RELEASE_113.notice)).toBeLessThan(html.indexOf('省流版'))
    expect(html.match(/role="note"/g)).toHaveLength(1)
    expect(html).toContain('aria-label="测试版本说明"')
    for (const label of ['提前发布说明', '重复研究说明', '旧存档与阵图备份提醒']) expect(html).not.toContain(`aria-label="${label}"`)
    expect(html.indexOf('省流版')).toBeLessThan(html.indexOf('图录分享与法阵卡片'))
    expect(html).toContain('1 / 8')
    expect(APP_VERSION).toBe(`v${RELEASE_113.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_113.version)
    expect(RELEASE_113.version.split('.').slice(0, -1)).toEqual(RELEASE_112.version.split('.').slice(0, -1))
    expect(Number(RELEASE_113.version.split('.').at(-1))).toBe(Number(RELEASE_112.version.split('.').at(-1)) + 1)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const release of [RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110]) for (const path of [`docs/releases/${release.version}.md`, 'CHANGELOG.md']) {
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
