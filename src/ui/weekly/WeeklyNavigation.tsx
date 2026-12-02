import { t, useLocale } from '../../i18n'
import { openWiki, referenceTargetForTerm } from '../codex/wikiReference'
import { useUI } from '../store'
import { closeWeeklyWorkshop } from './workshop'
import './weekly.css'

export function WeeklyNavigation() {
  useLocale()
  const view = useUI(s => s.view)
  const setModal = useUI(s => s.setModal)
  const resumeStudio = useUI(s => s.resumeStudio)
  return <header className="topbar weekly-nav">
    <strong className="serif">{t('weekly.workshop')}</strong>
    <div className="tb-right">
      {view !== 'studio' && <button className="btn sm" onClick={resumeStudio}>{t('weekly.backToWorkshop')}</button>}
      <button className="btn sm" onClick={() => openWiki(referenceTargetForTerm('capacity'))}>{t('weekly.wiki')}</button>
      <button className="btn sm" onClick={() => setModal({ kind: 'weekly' })}>{t('weekly.title')}</button>
      <button className="btn ghost sm" onClick={closeWeeklyWorkshop}>{t('weekly.leave')}</button>
    </div>
  </header>
}