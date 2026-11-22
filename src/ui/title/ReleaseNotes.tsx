import { t, useLocale } from '../../i18n'
import { GlossaryText } from '../kit/Tip'
import { useMemo, useState } from 'react'
import { Icon } from '../kit/Icon'
import { RELEASE_101 } from './release101'
import { RELEASE_102 } from './release102'
import { RELEASE_103 } from './release103'
import { RELEASE_104 } from './release104'
import { RELEASE_110 } from './release110'
import { RELEASE_111 } from './release111'
import { RELEASE_112 } from './release112'
import { RELEASE_113 } from './release113'
import { RELEASE_114 } from './release114'
import { RELEASE_115 } from './release115'
import { RELEASE_116 } from './release116'
import { RELEASE_117 } from './release117'
import { RELEASE_2000 } from './release2000'
import { RELEASE_118 } from './release118'
// Keep the newest prose next to its catalog in the release data chunk for gzip reuse.
import { RELEASE_2100 } from './release2100'
import { RELEASE_2101 } from './release2101'
import { RELEASE_4000 } from './release4000'
import { RELEASE_4001 } from './release4001'
import { RELEASE_4002 } from './release4002'
import { RELEASE_4003 } from './release4003'
import { RELEASE_4004 } from './release4004'
import { RELEASE_4005 } from './release4005'
import { RELEASE_4006 } from './release4006'
import { RELEASE_4007 } from './release4007'
import { RELEASE_5000 } from './release5000'
import { localizeReleaseText } from './releaseText'
import './releaseNotes.css'
import { desktop } from '../desktop'

// Latest first. Add future announcements here and keep the historical copy.
const releases = [RELEASE_5000, RELEASE_4007, RELEASE_4006, RELEASE_4005, RELEASE_4004, RELEASE_4003, RELEASE_4002, RELEASE_4001, RELEASE_4000, RELEASE_2101, RELEASE_2100, RELEASE_2000, RELEASE_118, RELEASE_117, RELEASE_116, RELEASE_115, RELEASE_114, RELEASE_113, RELEASE_112, RELEASE_111, RELEASE_110, RELEASE_104, RELEASE_103, RELEASE_102, RELEASE_101] as const


function localizeRelease<T>(value: T): T {
  if (typeof value === 'string') return localizeReleaseText(value) as T
  if (Array.isArray(value)) return value.map(localizeRelease) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, localizeRelease(item)])) as T
  return value
}

export function ReleaseNotes() {
  const locale = useLocale()
  const [page, setPage] = useState(0)
  const release = useMemo(() => localizeRelease(releases[page]), [page, locale])
  const noticeTitle = 'noticeTitle' in release ? release.noticeTitle : t('ui.text.948ceaea77')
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
      <div className="release-kicker"><span>{t('ui.text.4538a730b7')}</span><time dateTime={release.date.replaceAll('.', '-')} className="mono">{release.date}</time></div>
      <h2 className="serif" id="release-title" aria-live="polite">{release.title}</h2>
      <p><GlossaryText>{release.intro}</GlossaryText></p>
      {'notice' in release && <div className="release-notice" role="note" aria-label={noticeTitle}><strong>{noticeTitle}</strong><p>{release.notice}</p></div>}
      {'researchNotice' in release && <div className="release-notice" role="note" aria-label={t('ui.text.3ea90013b0')}><strong>{t('ui.text.3ea90013b0')}</strong><p>{release.researchNotice}</p></div>}
      {'saveWarning' in release && <div className="release-notice" role="note" aria-label={t('ui.text.2385cf5126')}><strong>{t('ui.text.2385cf5126')}</strong><p>{release.saveWarning}</p></div>}
      <div className="release-tags" aria-label={t('ui.text.e9198c29a6')}>{release.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
    </header>
    <nav className="release-pagination" aria-label={t('ui.text.312468d75c')}>
      <button className="btn ghost sm" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}><Icon name="chevronLeft" size={14} />{t('studio.geometry.previousPage')}</button>
      <span className="release-page mono" aria-live="polite">v{release.version}<small>{page + 1} / {releases.length}</small></span>
      <button className="btn ghost sm" disabled={page === releases.length - 1} onClick={() => setPage(p => Math.min(releases.length - 1, p + 1))}>{t('studio.geometry.nextPage')}<Icon name="chevronRight" size={14} /></button>
    </nav>
    <div key={release.version} className="release-content" tabIndex={0} role="region" aria-label={t('ui.text.07f6ff197c', { p0: release.version })}>
      {release.sections.map((section, i) => <section className="release-section" key={section.id}>
        <h3><span className="release-index mono">{String(i + 1).padStart(2, '0')}</span><Icon name={section.icon} size={18} /><span className="serif">{section.title}</span></h3>
        <ul>{section.items.map(([title, body]) => <li key={title}><strong>{title}</strong><p><GlossaryText>{body}</GlossaryText></p></li>)}</ul>
      </section>)}
      {'saveNote' in release && <p className="release-save-note"><GlossaryText><Icon name="save" size={16} /><span>{release.saveNote}</span></GlossaryText></p>}
    </div>
    {!desktop && <div className="release-play-tip"><Icon name="computer" size={17} /><span>{t('ui.text.2e7b914a46')}</span></div>}
    <footer className="release-community">
      <div><span className="release-community-label">{t('ui.text.678c9d0939')}</span><div className="release-group">{t('ui.text.44af8199a9')}<strong className="mono">{release.community}</strong></div></div>
      <button className="btn ghost sm" onClick={copyGroup} aria-label={t('ui.text.f5ac4b54c2')}>{copyState === 'copied' ? t('share.copied') : t('ui.text.f596ae9e05')}<Icon name={copyState === 'copied' ? 'check' : 'copy'} size={14} /></button>
      <span className="release-copy-status" role="status">{copyState === 'copied' ? t('ui.text.98bfa32ac5') : copyState === 'manual' ? t('ui.text.7379d50312') : ''}</span>
    </footer>
  </aside>
}
