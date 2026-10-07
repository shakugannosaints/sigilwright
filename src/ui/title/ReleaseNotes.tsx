import { GlossaryText } from '../kit/Tip'
import { useState } from 'react'
import { Icon } from '../kit/Icon'
import { RELEASE_101 } from './release101'
import { RELEASE_102 } from './release102'
import { RELEASE_103 } from './release103'
import { RELEASE_104 } from './release104'
import { RELEASE_110 } from './release110'
import { RELEASE_111 } from './release111'
import { RELEASE_112 } from './release112'
import { RELEASE_113 } from './release113'
import './releaseNotes.css'

// Latest first. Add future announcements here and keep the historical copy.
const releases = [RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101] as const

export function ReleaseNotes() {
  const [page, setPage] = useState(0)
  const release = releases[page]
  const noticeTitle = 'noticeTitle' in release ? release.noticeTitle : '提前发布说明'
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle')
  const copyGroup = async () => {
    try {
      await navigator.clipboard.writeText(release.community)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }
  return <aside className="release-notes" aria-labelledby="release-title">
    <header className="release-header">
      <div className="release-kicker"><span>更新公告</span><time dateTime={release.date.replaceAll('.', '-')} className="mono">{release.date}</time></div>
      <h2 className="serif" id="release-title" aria-live="polite">{release.title}</h2>
      <p><GlossaryText>{release.intro}</GlossaryText></p>
      {'notice' in release && <div className="release-notice" role="note" aria-label={noticeTitle}><strong>{noticeTitle}</strong><p>{release.notice}</p></div>}
      {'researchNotice' in release && <div className="release-notice" role="note" aria-label="重复研究说明"><strong>重复研究说明</strong><p>{release.researchNotice}</p></div>}
      {'saveWarning' in release && <div className="release-notice" role="note" aria-label="旧存档与阵图备份提醒"><strong>旧存档与阵图备份提醒</strong><p>{release.saveWarning}</p></div>}
      <div className="release-tags" aria-label="更新重点">{release.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
    </header>
    <nav className="release-pagination" aria-label="更新公告版本翻页">
      <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}><Icon name="chevronLeft" size={14} />上一页</button>
      <span className="release-page mono" aria-live="polite">v{release.version}<small>{page + 1} / {releases.length}</small></span>
      <button className="btn ghost sm" disabled={page === releases.length - 1} onClick={() => setPage(p => Math.min(releases.length - 1, p + 1))}>下一页<Icon name="chevronRight" size={14} /></button>
    </nav>
    <div key={release.version} className="release-content" tabIndex={0} role="region" aria-label={`${release.version} 更新详情`}>
      {release.sections.map((section, i) => <section className="release-section" key={section.id}>
        <h3><span className="release-index mono">{String(i + 1).padStart(2, '0')}</span><Icon name={section.icon} size={18} /><span className="serif">{section.title}</span></h3>
        <ul>{section.items.map(([title, body]) => <li key={title}><strong>{title}</strong><p><GlossaryText>{body}</GlossaryText></p></li>)}</ul>
      </section>)}
      <p className="release-save-note"><GlossaryText><Icon name="save" size={16} /><span>{release.saveNote}</span></GlossaryText></p>
    </div>
    <div className="release-play-tip"><Icon name="computer" size={17} /><span>推荐使用电脑游玩</span></div>
    <footer className="release-community">
      <div><span className="release-community-label">交流构图 · 反馈建议</span><div className="release-group">QQ群 <strong className="mono">{release.community}</strong></div></div>
      <button className="btn ghost sm" onClick={copyGroup} aria-label="复制 QQ 群号">{copyState === 'copied' ? '已复制' : '复制群号'}<Icon name={copyState === 'copied' ? 'check' : 'copy'} size={14} /></button>
      <span className="release-copy-status" role="status">{copyState === 'copied' ? '群号已复制' : copyState === 'manual' ? '请选中群号复制' : ''}</span>
    </footer>
  </aside>
}
