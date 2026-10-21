import { useEffect, useId, useRef, useState } from 'react'
import { t, useLocale } from '../../i18n'
import { Icon } from '../kit/Icon'
import { useDismiss } from '../kit/useDismiss'
import shiftChessCover from './images/shift-chess.jpg'
import './otherGames.css'

// Add future games here; the shared list handles links, covers and scrolling.
const OTHER_GAMES = [
  { id: 'shift-chess', name: 'Shift Chess', description: 'title.otherGames.shiftChess', cover: shiftChessCover, url: 'https://store.steampowered.com/app/4746450/' },
]

export function OtherGames() {
  useLocale()
  const [open,setOpen]=useState(false)
  const id=useId(),trigger=useRef<HTMLButtonElement>(null),firstLink=useRef<HTMLAnchorElement>(null)
  const dismiss=useDismiss(open,()=>setOpen(false),null)
  useEffect(()=>{if(open)firstLink.current?.focus({preventScroll:true})},[open])
  return <div className="other-games-dock" {...dismiss} onBlur={event=>{
    if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setOpen(false)
  }} onKeyDown={event=>{
    if(event.key==='Escape'&&open){event.stopPropagation();setOpen(false);trigger.current?.focus({preventScroll:true})}
  }}>
    <button ref={trigger} type="button" className="other-games-trigger" aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>setOpen(value=>!value)}>
      <Icon name="album" size={16}/><span>{t('title.otherGames')}</span><Icon name={open?'chevronDown':'chevronUp'} size={12}/>
    </button>
    {open&&<section id={id} className="other-games-panel" aria-labelledby={`${id}-heading`}>
      <div className="other-games-heading"><h2 id={`${id}-heading`} className="serif">{t('title.otherGames')}</h2><button type="button" className="btn ghost icon" aria-label={t('common.close')} onClick={()=>{setOpen(false);trigger.current?.focus({preventScroll:true})}}><Icon name="close" size={14}/></button></div>
      <ul className="other-games-list">{OTHER_GAMES.map((game,index)=><li key={game.id}>
        <a ref={index===0?firstLink:undefined} className="other-game" href={game.url} target="_blank" rel="noopener noreferrer" aria-label={t('title.otherGames.visit',{name:game.name})}>
          <div className="other-game-cover"><Icon name="grid" size={36}/><img src={game.cover} alt="" width={460} height={215} decoding="async" onError={event=>{event.currentTarget.hidden=true}}/></div>
          <div className="other-game-info"><span className="other-game-name latin">{game.name}</span><span className="other-game-description">{t(game.description)}</span><span className="other-game-store">{t('title.otherGames.store')}<span aria-hidden="true">↗</span></span></div>
        </a>
      </li>)}</ul>
    </section>}
  </div>
}
