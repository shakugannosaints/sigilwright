import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Game } from '../../core/economy/game'
import type { SaveSlotId } from '../../core/save/slots'
import type { Skin } from '../skin'
import { SigilVector } from '../sigil/render'
import { findMenuArtwork, type MenuArtwork } from './menuArtwork'

/** The save is already playable before any artwork lookup begins. */
export function TitleArtwork({owner, slot, skin}: {owner: Game; slot: SaveSlotId; skin: Skin}) {
  const host = document.getElementById('entry-art')
  const [art, setArt] = useState<MenuArtwork>()
  useEffect(() => {
    if (!host) return
    let live = true, idle = 0, timer = 0
    const load = () => {
      void findMenuArtwork(owner, slot, skin).then(value => { if (live) setArt(value) })
    }
    const frame = requestAnimationFrame(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(load)
      else timer = window.setTimeout(load, 16)
    })
    return () => {
      live = false
      cancelAnimationFrame(frame)
      if (idle) window.cancelIdleCallback(idle)
      clearTimeout(timer)
    }
  }, [host, owner, slot, skin])

  useLayoutEffect(() => {
    const desk = host?.closest<HTMLElement>('#entry-desk')
    if (!art || !desk) return
    desk.dataset.art = art.design.id
    desk.dataset.artMode = art.href ? 'bitmap' : 'vector'
    return () => { delete desk.dataset.art; delete desk.dataset.artMode }
  }, [host, art])

  if (!host || !art) return null
  if (art.href) {
    // The normal library bitmap is sized for a small print. Keep its original line density.
    return createPortal(<figure className="desk-proof" data-art-source="bitmap">
      <img src={art.href} alt="" width={128} height={128}/>
      <figcaption>{art.design.name}</figcaption>
    </figure>, host.closest('.desk-instrument')!)
  }
  return createPortal(<g className="desk-art" data-art-source="vector">
    <SigilVector doc={art.design.doc} size={336} stroke={1.25} nestedContent={null} paper={skin==='brass'}/>
  </g>, host)
}
