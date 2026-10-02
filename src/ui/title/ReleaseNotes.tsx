import { useState } from 'react'
import { Icon } from '../kit/Icon'
import { RELEASE_102 as release } from './release102'
import './releaseNotes.css'

export function ReleaseNotes() {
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
      <div className="release-kicker"><span>更新公告</span><time dateTime="2026-10-02" className="mono">{release.date}</time></div>
      <h2 className="serif" id="release-title">{release.title}</h2>
      <p>{release.intro}</p>
      <div className="release-tags" aria-label="更新重点"><span>草稿保存</span><span>使魔控制</span><span>几何与成长</span></div>
    </header>
    <div className="release-content" tabIndex={0} role="region" aria-label="1.0.2 更新详情">
      {release.sections.map((section, i) => <section className="release-section" key={section.id}>
        <h3><span className="release-index mono">0{i + 1}</span><Icon name={section.icon} size={18} /><span className="serif">{section.title}</span></h3>
        <ul>{section.items.map(([title, body]) => <li key={title}><strong>{title}</strong><p>{body}</p></li>)}</ul>
      </section>)}
      <p className="release-save-note"><Icon name="save" size={16} /><span>{release.saveNote}</span></p>
    </div>
    <footer className="release-community">
      <div><span className="release-community-label">交流构图 · 反馈建议</span><div className="release-group">QQ群 <strong className="mono">{release.community}</strong></div></div>
      <button className="btn ghost sm" onClick={copyGroup} aria-label="复制 QQ 群号">{copyState === 'copied' ? '已复制' : '复制群号'}<Icon name={copyState === 'copied' ? 'check' : 'copy'} size={14} /></button>
      <span className="release-copy-status" role="status">{copyState === 'copied' ? '群号已复制' : copyState === 'manual' ? '请选中群号复制' : ''}</span>
    </footer>
  </aside>
}
