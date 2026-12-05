import { memo, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { SkinContext } from '../skin'
import type { AlbumEntry } from '../../core/economy/types'
import type { SigilDoc } from '../../core/sigil/types'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { lightPaintGround } from '../sigil/paintFinish'
import { SIGIL_COLOR_TOKENS } from '../sigil/appearance'
import { cachedBitmap, keepBitmap, type Bitmap } from '../sigil/bitmap'
import { useDisplayActive } from '../kit/DisplayActivity'
import { FileShareButton } from '../kit/FileShareButton'
import { Icon } from '../kit/Icon'
import { useUI } from '../store'
import { albumArtwork, albumSnapshot, renderAlbumArtwork } from './artwork'
import { PanCanvas } from '../kit/PanCanvas'
import { PreviewPlaceholder, useSigilPreviews } from '../kit/PreviewPolicy'

const palette = () => {
  const css = getComputedStyle(document.documentElement)
  return new Map([...SIGIL_COLOR_TOKENS, '--bg-0'].map(k => [k, css.getPropertyValue(k).trim()]))
}

/** Resolution follows the actual square fitted inside the card, including DPR. */
export const AlbumArtworkImage = memo(function AlbumArtworkImage({ doc, version, name }: { doc: SigilDoc; version: string; name: string }) {
  const enabled = useSigilPreviews()
  return enabled ? <VisibleArtwork doc={doc} version={version} name={name}/> : <PreviewPlaceholder size={128} className="al-art"/>
})
function VisibleArtwork({doc,version,name}:{doc:SigilDoc;version:string;name:string}) {
  useLocale()
  const skin = useContext(SkinContext)
  const host = useRef<HTMLDivElement>(null), active = useDisplayActive()
  const [pixels, setPixels] = useState(256)
  const paper = lightPaintGround(skin, 'preview')
  const art = useMemo(() => albumArtwork(doc, id => game.state.designs[id]?.doc, paper), [doc, version, paper])
  const colors = palette(), key = JSON.stringify([art.identity, pixels, [...colors]])
  const [loaded, setLoaded] = useState<{ key: string; bitmap: Bitmap; skin: typeof skin }>()
  const [error, setError] = useState<string>()
  const bitmap = cachedBitmap(key) ?? (loaded?.key === key ? loaded.bitmap : undefined)
  useEffect(() => {
    const element = host.current
    if (!active || !element) return
    const update = () => {
      const rect = element.getBoundingClientRect()
      const side = Math.min(rect.width, rect.height)
      if (side > 0) setPixels(Math.max(128, Math.min(1024, Math.ceil(side * Math.min(2, window.devicePixelRatio || 1) / 32) * 32)))
    }
    const observer = new ResizeObserver(update)
    observer.observe(element); window.addEventListener('resize', update); update()
    return () => { observer.disconnect(); window.removeEventListener('resize', update) }
  }, [active])
  useEffect(() => {
    if (!active) return
    setError(undefined)
    const hit = cachedBitmap(key)
    if (hit) { setLoaded({ key, bitmap: hit, skin }); return }
    const abort = new AbortController()
    // Let layout settle before creating a job at the initial resolution.
    const timer = window.setTimeout(() => {
      void renderAlbumArtwork(art, pixels, colors, abort.signal).then(bitmap => {
        if (!abort.signal.aborted) { keepBitmap(key, bitmap); setLoaded({ key, bitmap, skin }) }
      }).catch(error => { if (!abort.signal.aborted) { console.warn('[album] artwork', error); setError(key) } })
    }, 40)
    return () => { clearTimeout(timer); abort.abort() }
  }, [key, active, skin])
  // A complete previous revision remains visible while its replacement paints.
  const shown = bitmap ?? (loaded?.skin === skin ? loaded.bitmap : undefined)
  return <div className="al-art" ref={host} data-art-pixels={bitmap?.pixels ?? 0}
    data-art-status={bitmap ? 'ready' : error === key ? 'error' : 'painting'} aria-busy={!bitmap && error !== key}>
    {shown ? <img src={shown.href} alt={name} /> : <svg viewBox="-1.2 -1.2 2.4 2.4" aria-hidden><circle r="1" fill="none" stroke="var(--gold)" strokeWidth=".008" opacity=".3" /></svg>}
    {error === key && <span className="al-art-error" role="status">{t('album.snapshot.failed')}</span>}
  </div>
}

export function AlbumSnapshotButton({ entry, version }: { entry: AlbumEntry; version: string }) {
  useLocale()
  const skin = useContext(SkinContext)
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false)
  const [prepared, setPrepared] = useState<{ blob: Blob; name: string }>()
  const current = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    setBusy(false); setFailed(false); setPrepared(undefined)
    return () => { current.current?.abort(); current.current = undefined }
  }, [entry, version, skin])
  const save = async () => {
    if (busy) return
    const abort = new AbortController(); current.current = abort
    const art = albumArtwork(entry.doc, id => game.state.designs[id]?.doc, lightPaintGround(skin, 'preview')), colors = palette()
    setBusy(true); setFailed(false)
    try {
      const blob = await albumSnapshot(entry, art, colors, abort.signal)
      if (abort.signal.aborted) return
      const url = URL.createObjectURL(blob), link = document.createElement('a')
      // eslint-disable-next-line no-control-regex -- Strip filename control characters from player-authored names.
      link.href = url; link.download = `Sigilwright-${entry.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 100) || t('nav.album.short')}.png`
      setPrepared({ blob, name: link.download })
      document.body.append(link); link.click(); link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      if (!abort.signal.aborted) { console.warn('[album] snapshot', error); setFailed(true) }
    } finally {
      if (current.current === abort && !abort.signal.aborted) { current.current = undefined; setBusy(false) }
    }
  }
  return <div className="al-snapshot-actions">
    <button className="btn sm" disabled={busy} onClick={() => void save()}><Icon name="export" size={14} />{t(busy ? 'album.snapshot.saving' : 'album.snapshot.save')}</button>
    <FileShareButton blob={prepared?.blob} filename={prepared?.name ?? 'Sigilwright.png'} />
    <span className="an-sub mono">PNG · 2048 × 2048</span>
    {failed && <span className="warn" role="alert">{t('album.snapshot.failed')}</span>}
  </div>
}

export function AlbumArtworkDialog({ entry, version, onClose }: { entry: AlbumEntry; version: string; onClose: () => void }) {
  useLocale()
  const dialog = useRef<HTMLDialogElement>(null), label = useId()
  useEffect(() => {
    const el = dialog.current!, back = document.activeElement as HTMLElement | null
    if (typeof el.showModal === 'function') el.showModal()
    else { el.setAttribute('open', ''); el.querySelector('button')?.focus({ preventScroll: true }) }
    return () => { if (typeof el.close === 'function') el.close(); if (back && document.contains(back)) back.focus({ preventScroll: true }) }
  }, [])
  return <div className="al-art-overlay" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <dialog ref={dialog} className="al-art-dialog panel" role="dialog" aria-labelledby={label} aria-modal="true"
    onCancel={e => { e.preventDefault(); onClose() }} onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
      if (e.key === 'Tab') {
        const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
        const first = items[0], last = items.at(-1)
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
      }
    }}
    onPointerDown={e => { if (e.target === e.currentTarget) {
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose()
    } }}>
    <div className="modal-head"><span id={label} className="serif modal-title">{entry.name}</span><span className="spacer" />
      <button className="btn ghost icon" onClick={onClose} aria-label={t('common.close')}><Icon name="close" /></button></div>
    <PanCanvas className="al-art-large" zoomOnWheel fill minZoom={.5} pad={0} resetKey={entry.id}>
      <div className="al-art-zoom"><AlbumArtworkImage doc={entry.doc} version={version} name={entry.name} /></div>
    </PanCanvas>
    <div className="al-share-actions"><AlbumSnapshotButton entry={entry} version={version} />
      <button className="btn sm" onClick={() => { onClose(); useUI.getState().setModal({ kind: 'share-album', albumId: entry.id }) }}><Icon name="share" size={14} />{t('album.share')}</button>
    </div>
  </dialog></div>
}
