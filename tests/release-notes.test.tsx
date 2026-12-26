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
import { RELEASE_116 } from '../src/ui/title/release116'
import { RELEASE_117 } from '../src/ui/title/release117'
import { RELEASE_2000 } from '../src/ui/title/release2000'
import { RELEASE_2100 } from '../src/ui/title/release2100'
import { RELEASE_2101 } from '../src/ui/title/release2101'
import { RELEASE_4000 } from '../src/ui/title/release4000'
import { RELEASE_4001 } from '../src/ui/title/release4001'
import { RELEASE_4002 } from '../src/ui/title/release4002'
import { RELEASE_4003 } from '../src/ui/title/release4003'
import { RELEASE_4004 } from '../src/ui/title/release4004'
import { RELEASE_4005 } from '../src/ui/title/release4005'
import { RELEASE_4006 } from '../src/ui/title/release4006'
import { RELEASE_4007 } from '../src/ui/title/release4007'
import { RELEASE_5000 } from '../src/ui/title/release5000'
import { RELEASE_118 } from '../src/ui/title/release118'
import { setLocale } from '../src/i18n'
import { localizeReleaseText } from '../src/ui/title/releaseText'
import { getExtendedCatalog, loadExtendedCatalog } from '../src/i18n/extendedCatalogs'
import english from '../src/ui/title/releases.en.json'

describe('0.5.0.0 release announcement', () => {
  it('does not advertise the withdrawn boundary and infinity content', () => {
    const current = [JSON.stringify(RELEASE_118), readFileSync('docs/releases/0.1.1.8.md', 'utf8'),
      readFileSync('CHANGELOG.md', 'utf8').split('## 0.1.1.8')[1].split('## 0.1.1.5')[0]]
    for (const text of current) expect(text).not.toMatch(/毕业后续|边界研究|无穷|ℵ/)
  })

  it('uses four-part development versions throughout the release history', () => {
    for (const release of [RELEASE_5000, RELEASE_4007, RELEASE_4006, RELEASE_4005, RELEASE_4004, RELEASE_4003, RELEASE_4002, RELEASE_4001, RELEASE_4000, RELEASE_2101, RELEASE_2100, RELEASE_2000, RELEASE_118, RELEASE_117, RELEASE_116, RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
      expect(release.version).toMatch(/^0\.\d+\.\d+\.\d+$/)
      expect(release.title).toContain(release.version)
      expect(JSON.stringify(release)).not.toMatch(/(?<![\d.])1\.[01]\.\d+/)
    }
  })

  it('opens with the current announcement and requested notice before the detailed changes', () => {
    const html = renderToStaticMarkup(<ReleaseNotes />)
    expect(html).toMatch(/<a[^>]*href="https:\/\/qm\.qq\.com\/q\/e8zAUXvdWE"[^>]*>加入 QQ 群<\/a>/)
    const visibleText = html.replace(/<[^>]*>/g, '')
    expect(RELEASE_2000.intro).toBe('我们注意到一些法师已经来到了一切的终点……才怪！')
    expect(RELEASE_2100.intro).toBe('号外！号外！最新魔法研究成果已在实验环境实现量产！')
    expect(RELEASE_2101.intro).toBe('工作台升级了！学院再次为大家提供了最新版本的法阵制作工具，现在一切都会更加快捷。')
    expect(RELEASE_2101.notice).toBe(RELEASE_2100.notice)
    expect(RELEASE_4000.intro).toBe('是的，一切都会有它的尽头，但不是现在。')
    expect(RELEASE_4000.notice).toBe('这版主要尝试新的毕业后玩法，扩展并调整了毕业后的流程。机制和数值都还在试验，遇到问题欢迎反馈。')
    expect(RELEASE_4003.intro).toBe('有学徒向学院反映，增幅阵的教材太旧了。新版教材这就发给大家！')
    expect(RELEASE_4003.noticeTitle).toBe('测试版本')
    expect(RELEASE_4003.notice).toBe('游戏还在测试中，遇到问题欢迎反馈。')
    expect(RELEASE_4006.intro).toBe('法师们发现了新的阵位图构造方法！大胆尝试吧！')
    expect(RELEASE_4007.intro).toBe('图书馆新进了一批辅导书！')
    expect(RELEASE_5000.intro).toBe('学院即将在其他位面开办分校，这是分校创立前的最后一次更新。')
    expect(visibleText).toContain(RELEASE_5000.intro)
    expect(RELEASE_2000.title).toBe('0.2.0.0 更新 · 终点之后')
    expect(RELEASE_2000.notice).toBe('这次先放出毕业后的玩法预览。流程和内容都还没做完，也没有经过任何测试。遇到问题或有新想法，欢迎告诉我们。上一版有手机玩家反馈游戏崩溃，目前还没有修复计划，建议用电脑浏览器游玩。')
    expect(RELEASE_2100.notice).toContain('本版仍是实验预览')
    expect(RELEASE_2100.notice).toContain('后续流程和数值平衡都还可能调整')
    expect(RELEASE_2100.notice).toContain('目前还没有修复计划，建议用电脑浏览器游玩')
    expect(RELEASE_2100.notice).not.toContain('没有经过任何测试')
    expect(html).toContain(RELEASE_5000.notice)
    expect(html.indexOf(RELEASE_5000.notice)).toBeLessThan(html.indexOf('<section class="release-section">'))
    expect(html.match(/role="note"/g)).toHaveLength(1)
    expect(html).toContain('aria-label="测试版本"')
    expect(RELEASE_4002.intro).toBe('很遗憾地通知大家，法师世界遭到了二向箔打击。')
    expect(RELEASE_4007).not.toHaveProperty('saveNote')
    expect(RELEASE_4006).not.toHaveProperty('saveNote')
    expect(html).not.toContain('release-save-note')
    for (const path of ['src/ui/title/release4006.ts', 'docs/releases/0.4.0.6.md', 'CHANGELOG.md', 'src/ui/title/releases.en.json']) expect(readFileSync(path, 'utf8')).not.toContain('旧地脉线按本版规则重新计算收益。')
    expect(html).toContain(RELEASE_5000.title)
    expect(html).toContain('1 / 25')
    expect(APP_VERSION).toBe(`v${RELEASE_5000.version}`)
    expect(JSON.parse(readFileSync('package.json', 'utf8')).version).toBe(RELEASE_5000.version)
  })

  it('keeps the standalone announcement and changelog in sync with the game', () => {
    for (const release of [RELEASE_5000, RELEASE_4007, RELEASE_4006, RELEASE_4005, RELEASE_4004, RELEASE_4003, RELEASE_4002, RELEASE_4001, RELEASE_4000, RELEASE_2101, RELEASE_2100, RELEASE_2000, RELEASE_118, RELEASE_117, RELEASE_116, RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110]) for (const path of [`docs/releases/${release.version}.md`, 'CHANGELOG.md']) {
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

  it('localizes every announcement and displays the current notice', () => {
    setLocale('en-US')
    try {
      const strings = (value: unknown): string[] => typeof value === 'string' ? [value]
        : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : []
      for (const release of [RELEASE_5000, RELEASE_4007, RELEASE_4006, RELEASE_4005, RELEASE_4004, RELEASE_4003, RELEASE_4002, RELEASE_4001, RELEASE_4000, RELEASE_2101, RELEASE_2100, RELEASE_2000, RELEASE_118, RELEASE_117, RELEASE_116, RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101]) {
        for (const value of strings(release)) {
          expect(value).not.toMatch(/[\u300c-\u300f\uff62\uff63]/u)
          expect(localizeReleaseText(value), value).not.toMatch(/\p{Script=Han}/u)
        }
      }
      const html = renderToStaticMarkup(<ReleaseNotes />)
      expect(html).toMatch(/<a[^>]*href="https:\/\/discord\.gg\/vg2hRq9hEH"[^>]*>Join Discord<\/a>/)
      expect(html).toContain(localizeReleaseText(RELEASE_5000.notice))
      expect(html.match(/role="note"/g)).toHaveLength(1)
      expect(html).not.toMatch(/\p{Script=Han}/u)
    } finally { setLocale('zh-CN') }
  })

  it.each(['ja-JP', 'ru-RU'] as const)('loads the complete release archive for %s', async locale => {
    await loadExtendedCatalog(locale)
    const translated = getExtendedCatalog(locale)!.releases
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort())
    for (const [key, value] of Object.entries(translated)) expect(value.trim(), key).not.toBe('')
    setLocale(locale)
    try {
      expect(localizeReleaseText(RELEASE_5000.intro)).toBe(translated[RELEASE_5000.intro])
      expect(renderToStaticMarkup(<ReleaseNotes />)).toContain(translated[RELEASE_5000.intro])
    } finally { setLocale('zh-CN') }
  })
})
