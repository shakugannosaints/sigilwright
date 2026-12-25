import { t, useLocale } from '../../i18n'
import { openWiki } from '../codex/wikiReference'
import { useUI } from '../store'
import { closeWeeklyWorkshop } from './workshop'
import { game } from '../runtime'
import { WeeklyGame } from '../../core/economy/weekly'
import { WeeklyConditions } from './WeeklyRequirements'
import './weekly.css'

export function WeeklyNavigation() {
  useLocale()
  const view = useUI(s => s.view)
  const setModal = useUI(s => s.setModal)
  const resumeStudio = useUI(s => s.resumeStudio)
  if (!(game instanceof WeeklyGame)) return null
  const { trial } = game
  return <>
    <header className="topbar weekly-nav">
      <strong className="serif">{t('weekly.workshop')}</strong>
      <div className="tb-right">
        {view !== 'studio' && <button className="btn sm" onClick={resumeStudio}>{t('weekly.backToWorkshop')}</button>}
        <button className="btn sm" onClick={() => openWiki({ id: 'weekly', section: 'requirements' })}>{t('weekly.wiki')}</button>
        <button className="btn sm" onClick={() => setModal({ kind: 'weekly' })}>{t('weekly.title')}</button>
        <button className="btn ghost sm" onClick={closeWeeklyWorkshop}>{t('weekly.leave')}</button>
      </div>
    </header>
    {view === 'studio' && <details key={trial.id} className="weekly-strip" open>
      <summary>{t('weekly.objective.' + trial.objective.kind)}</summary>
      <div className="weekly-brief"><WeeklyConditions trial={trial} /></div>
    </details>}
  </>
}
