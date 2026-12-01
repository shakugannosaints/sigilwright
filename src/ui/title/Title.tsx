import { useRef, useState, useSyncExternalStore } from 'react'
import { APP_VERSION } from '../about'
import { fmtDuration, t, useLocale } from '../../i18n'
import { activeSaveSlot, canCreateActiveSave, canPlaySave, cancelSaveLoading, switchSaveSlotPersisted, game, hasSave, onSaveStatusChanged, saveSlotName, saveStatus } from '../runtime'
import { useSaveSlotsChange, useUI } from '../store'
import { startMusic, playTrack } from '../audio/music'
import { audioContext, sfx } from '../audio/sfx'
import { SpeedrunBadge } from '../shell/Speedrun'
import { LanguagePicker } from '../shell/LanguagePicker'
import { useReadingZoom } from '../kit/readingZoom'
import { useSigilPreviews } from '../kit/PreviewPolicy'
import { OtherGames } from './OtherGames'
import { desktop } from '../desktop'
import { leaveEntryMenu, type EntryDestination } from './entryMotion'
import { TitleArtwork } from './TitleArtwork'
import './title.css'

export function Title({onDepart}: {onDepart?: (destination: EntryDestination) => void}) {
  const reading=useReadingZoom('page.title'), locale=useLocale()
  useSaveSlotsChange()
  const setModal=useUI(s=>s.setModal), skin=useUI(s=>s.settings.skin), nonce=useUI(s=>s.gameNonce)
  const previews=useSigilPreviews()
  const [entering,setEntering]=useState(false), enteringRef=useRef(false)
  const menu=useRef<HTMLDivElement>(null)
  const {phase}=useSyncExternalStore(onSaveStatusChanged,saveStatus)
  const waiting=phase==='loading'||phase==='preparing', playable=canPlaySave()
  const fresh=canCreateActiveSave(), slot=activeSaveSlot()
  const saved=!fresh&&hasSave()&&(game.state.designOrder.length>0||!!game.state.studioDraft?.doc.shapes.length||game.state.life.playTime>5)
  const enter=async()=>{
    if(enteringRef.current||!canPlaySave())return
    enteringRef.current=true;setEntering(true)
    try {
      if(fresh){
        const result=await switchSaveSlotPersisted(slot,'normal')
        if(!result.ok){useUI.getState().toast({tone:'plain',titleKey:'settings.slots.'+result.reason});return}
      }
      audioContext();startMusic();playTrack('workshop');sfx('open')
      const blueprint=saved&&!(game.state.studioDraft&&game.state.designOrder.length===0)
      if (!menu.current) return
      const moving = onDepart && await leaveEntryMenu(menu.current)
      if (!menu.current || !canPlaySave()) return
      if (moving) onDepart(blueprint?'blueprint':'studio')
      if(blueprint)useUI.getState().setView('blueprint')
      else useUI.getState().resumeStudio()
    } finally {enteringRef.current=false;setEntering(false)}
  }
  return <div ref={menu} className="view title-screen entry-surface" {...reading}>
    <button type="button" className="entry-dial-hit" tabIndex={-1} aria-label={t(saved?'title.continue':'title.start')} disabled={entering||!playable} onClick={enter}/>
    <div className="entry-top"><LanguagePicker showLabel /></div>
    <div className="entry-layout">
      <header className="entry-word" lang={locale==='en-US'?'en':'zh'}>
        <div className="entry-brand">{locale==='en-US'?'法阵工学':'SIGILWRIGHT'}</div>
        <h1>{t('game.title')}</h1>
        <p className="entry-tag">{t('flavor.title.tagline')}</p>
      </header>
      <div className="entry-controls">
        <button type="button" className="ts-go" autoFocus disabled={entering||!playable} onClick={enter}>
          <span className="entry-pointer" aria-hidden="true"/>{t(saved?'title.continue':'title.start')}
        </button>
        <div className="entry-save">
          <span>{t('title.currentSave',{name:saveSlotName()||t('settings.slots.default',{n:slot})})}</span>
          {saved&&<span>{t('title.playTime',{t:fmtDuration(game.state.life.playTime*1000)})}</span>}
          {desktop&&saved&&<span>{t('settings.slots.last',{time:new Date(game.state.lastSeen).toLocaleString()})}</span>}
          <SpeedrunBadge/>
        </div>
        {waiting&&<div className="entry-save-state" role="status">{t('save.status.'+phase)} <button onClick={cancelSaveLoading}>{t('save.load.cancel')}</button></div>}
        {!playable&&!waiting&&<span className="warn">{t('settings.slots.unreadable')}</span>}
        <nav className="entry-menu">
          {desktop?.steam && <button onClick={()=>setModal({kind:'weekly'})}>{t('weekly.title')}</button>}
          <button className="save-status-button" onClick={()=>setModal({kind:'saves'})}>{t('settings.slots.title')}</button>
          <button className="ts-settings" onClick={()=>setModal({kind:'settings'})}>{t('settings.title')}</button>
          {desktop&&<button onClick={()=>desktop?.quit()}>{t('desktop.quit')}</button>}
        </nav>
      </div>
    </div>
    <footer className="entry-footer">
      {!desktop&&<OtherGames/>}
      <button className="entry-news" onClick={()=>setModal({kind:'release-notes'})} title={t('title.build')}>
        <span className="mono">{APP_VERSION}</span><span>{t('ui.text.4538a730b7')}</span>
      </button>
    </footer>
    {previews&&playable&&game.state.designOrder.length>0&&
      <TitleArtwork key={nonce+'-'+skin} owner={game} slot={slot} skin={skin}/>}
  </div>
}
