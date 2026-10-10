import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { t, useLocale } from '../../i18n'
import { game, onGameReplaced, saveNow, setCinematicPaused } from '../runtime'
import { useUI } from '../store'
import { useTipStore } from '../kit/Tip'
import { infinitySound } from '../audio/sfx'
import { setMusicVolume } from '../audio/music'
import { drawInkVision, INK_TRANSITION_SECONDS, inkTransitionPhase, smooth, visionDrawing } from './inkTransitionDrawing'
import './inkTransition.css'

interface Transition {
  owner: Game
  frame?: HTMLElement
  doc: SigilDoc
  resources: Record<string, string>
  reduced: boolean
}
let current: Transition | null = null
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
const publish = () => { for (const fn of listeners) fn() }

function frozenInterface(): HTMLElement | undefined {
  const live = document.querySelector<HTMLElement>('.app-root')
  if (!live) return
  const copy = live.cloneNode(true) as HTMLElement
  copy.inert = true; copy.setAttribute('aria-hidden', 'true')
  copy.querySelectorAll('.toasts,.tip-layer,.guide,.context-menu').forEach(x => x.remove())
  const originals = live.querySelectorAll('canvas'), copies = copy.querySelectorAll('canvas')
  copies.forEach((canvas, i) => {
    try {
      const image = new Image(); image.src = originals[i].toDataURL()
      image.className = canvas.className; image.style.cssText = canvas.style.cssText
      image.width = canvas.width; image.height = canvas.height; canvas.replaceWith(image)
    } catch { canvas.remove() }
  })
  return copy
}

export function beginInkTransition(event: { resources: Record<string, string> }): void {
  if (current || !game.state.inkWorld) return
  // Capture before the UI paints the new state. Persistence contains only the
  // already-settled economy, never fake counters or dream pigments.
  current = { owner: game, frame: frozenInterface(), doc: game.state.inkWorld.sourceDoc,
    resources: event.resources, reduced: useUI.getState().settings.reduceMotion }
  setCinematicPaused(true); saveNow(); useTipStore.getState().clear()
  useUI.setState({ inkTransition: true, view: 'blueprint', modal: null, toasts: [] })
  publish()
}

function finish(showArrival: boolean): void {
  const previous = current
  if (!previous) return
  current = null
  useUI.setState({ inkTransition: false })
  if (showArrival && previous.owner === game && game.state.flags['ink.entryPending']) {
    useUI.setState({ view: 'blueprint', modal: { kind: 'ink-entry' } })
  } else setCinematicPaused(false)
  publish()
}
onGameReplaced(() => { finish(false); setCinematicPaused(false) })

/** An interrupted/reloaded arrival resumes at the acknowledgement, not at reset. */
export function recoverInkArrival(): void {
  if (!current && game.state.flags['ink.entryPending'] && useUI.getState().view !== 'title') {
    setCinematicPaused(true)
    useUI.setState({ view: 'blueprint', modal: { kind: 'ink-entry' }, toasts: [] })
  }
}
export function acknowledgeInkArrival(): void {
  delete game.state.flags['ink.entryPending']; saveNow(); setCinematicPaused(false)
  useUI.setState({ modal: null, view: 'blueprint' }); game.bus.emit('change', undefined)
}

export function InkTransition() {
  useLocale()
  const transition = useSyncExternalStore(subscribe, () => current)
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), skip = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!transition || !host.current || !canvas.current) return
    const el = host.current, screen = canvas.current, c = screen.getContext('2d')!
    const frame = el.querySelector<HTMLElement>('.ink-frozen')!, shards = el.querySelector<HTMLElement>('.ink-shards')!
    if (transition.frame) frame.append(transition.frame)
    const drawing = transition.reduced ? undefined : visionDrawing(transition.doc, id => transition.owner.state.designs[id]?.doc)
    const sound = infinitySound(), music = useUI.getState().settings.music
    setMusicVolume(music * .13)
    if (!transition.reduced) sound.cue('rise')
    skip.current?.focus({ preventScroll: true })
    let raf = 0, elapsed = 0, last = performance.now(), fractured = false, previousPhase = '', counterAt = 0
    let width = innerWidth, height = innerHeight
    const cells = Array.from(frame.querySelectorAll<HTMLElement>('.resource-cell')).map(cell => ({
      amount: cell.querySelector<HTMLElement>('.res-amt'), rate: cell.querySelector<HTMLElement>('.res-rate'),
      // Only exponent presentation is used; large numeric strings remain strings.
      exponent: Math.min(999, Math.max(0, Number(transition.resources[cell.dataset.res ?? '']?.match(/e\+?(\d+)$/)?.[1] ?? 0))),
    }))
    const resize = () => {
      width = innerWidth; height = innerHeight
      const dpr = Math.min(devicePixelRatio || 1, 1.5)
      screen.width = Math.round(width * dpr); screen.height = Math.round(height * dpr)
      screen.style.width = `${width}px`; screen.style.height = `${height}px`
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const fracture = () => {
      fractured = true
      if (!transition.frame) return
      const center = [48, 49], boundary = [[0, 0], [34, 0], [71, 0], [100, 0], [100, 48], [100, 100], [67, 100], [32, 100], [0, 100], [0, 48]]
      boundary.forEach((p, i) => {
        const next = boundary[(i + 1) % boundary.length], piece = document.createElement('div')
        piece.className = 'ink-shard'; piece.style.clipPath = `polygon(${center[0]}% ${center[1]}%,${p[0]}% ${p[1]}%,${next[0]}% ${next[1]}%)`
        piece.append(transition.frame!.cloneNode(true)); shards.append(piece)
      })
      frame.style.visibility = 'hidden'
    }
    const tick = (now: number) => {
      const delta = Math.max(0, (now - last) / 1000); last = now
      if (!document.hidden) elapsed += Math.min(.1, delta)
      const end = transition.reduced ? 1.3 : INK_TRANSITION_SECONDS
      if (elapsed >= end) { finish(true); return }
      const phase = transition.reduced ? 'reduced' : inkTransitionPhase(elapsed)
      el.dataset.phase = phase
      el.style.background = !transition.reduced && elapsed >= 3.35 && elapsed < 11.2 ? '#020308' : 'transparent'
      if (phase !== previousPhase) {
        previousPhase = phase
        if (phase === 'fracture') sound.cue('break')
        if (phase === 'color') sound.cue('gather')
        if (phase === 'return') sound.cue('settle')
      }
      if (!transition.reduced) {
        if (elapsed < 3.35) {
          const shake = smooth((elapsed - 1.1) / 2.25) * 6
          frame.style.transform = `translate(${Math.sin(elapsed * 58) * shake}px,${Math.cos(elapsed * 67) * shake * .6}px)`
          if (elapsed - counterAt > .06) {
            counterAt = elapsed
            const infinite = elapsed > 2.75
            for (const cell of cells) {
              if (cell.amount) cell.amount.textContent = infinite ? '+∞' : `${(1 + (Math.floor(elapsed * 29) % 89) / 10).toFixed(2)}e${Math.floor(cell.exponent + (elapsed / 2.75) ** 5 * 1e12)}`
              if (cell.rate && infinite) cell.rate.textContent = '+∞/s'
            }
            frame.classList.toggle('ink-overflow', infinite)
          }
        } else {
          if (!fractured) fracture()
          const p = smooth((elapsed - 3.35) / 1.45)
          Array.from(shards.children).forEach((piece, i) => {
            const a = i * Math.PI * 2 / 10 - Math.PI * .75
            const node = piece as HTMLElement
            node.style.transform = `translate(${Math.cos(a) * width * p * .32}px,${Math.sin(a) * height * p * .35 + height * p ** 2 * .25}px) rotate(${(i % 2 ? 1 : -1) * p * (12 + i * 3)}deg) scale(${1 - p * .28})`
            node.style.opacity = String(1 - p)
          })
          if (elapsed >= 4.8 && shards.childElementCount) shards.replaceChildren()
        }
      } else frame.style.opacity = String(1 - smooth(elapsed / .65))
      const thumb = document.querySelector<HTMLElement>('.app-root [data-ink-source] .sigil-thumb, .app-root [data-ink-source] svg, .app-root [data-ink-source] img')?.getBoundingClientRect()
        ?? document.querySelector<HTMLElement>('.app-root [data-ink-source]')?.getBoundingClientRect()
      if (drawing || transition.reduced) drawInkVision(c, elapsed, width, height, drawing!,
        { x: thumb ? thumb.x + thumb.width / 2 : width / 2, y: thumb ? thumb.y + thumb.height / 2 : height / 2, size: thumb ? Math.min(thumb.width, thumb.height) : 96 }, transition.reduced)
      if (!transition.reduced && elapsed >= 3.05 && elapsed < 4.25) {
        const p = smooth((elapsed - 3.05) / .35)
        c.save(); c.globalAlpha = (1 - smooth((elapsed - 3.7) / .55)) * p; c.strokeStyle = '#f4dfbb'; c.lineWidth = 1.25
        for (let i = 0; i < 10; i++) {
          const a = i * Math.PI * 2 / 10, radius = Math.hypot(width, height)
          c.beginPath(); c.moveTo(width * .48, height * .49)
          for (let k = 1; k <= 7; k++) {
            const r = radius * k / 7, angle = a + Math.sin(k * 9 + i * 2) * .055
            c.lineTo(width * .48 + r * Math.cos(angle), height * .49 + r * Math.sin(angle))
          }
          c.stroke()
        }
        c.restore()
      }
      raf = requestAnimationFrame(tick)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(true); return }
      if ((e.key === 'Enter' || e.key === ' ') && e.target === skip.current) return
      e.preventDefault(); e.stopImmediatePropagation(); skip.current?.focus({ preventScroll: true })
    }
    const visibility = () => { last = performance.now(); sound.mute(document.hidden) }
    window.addEventListener('keydown', key, true); window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', visibility)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf); sound.stop(); setMusicVolume(useUI.getState().settings.music)
      window.removeEventListener('keydown', key, true); window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', visibility)
      frame.replaceChildren(); shards.replaceChildren()
    }
  }, [transition])
  if (!transition) return null
  return <div className="ink-transition" ref={host} role="dialog" aria-modal="true" aria-label={t('ink.entry.title')} data-reduced={transition.reduced}>
    <div className="ink-frozen" aria-hidden="true" /><div className="ink-shards" aria-hidden="true" />
    <canvas ref={canvas} aria-hidden="true" />
    <div className="ink-transition-caption serif" aria-hidden="true"><span>ℵ₀</span><small>{t('ink.transition.caption')}</small></div>
    <button ref={skip} className="ink-transition-skip" onClick={() => finish(true)}>{t('ink.transition.skip')}<kbd>Esc</kbd></button>
  </div>
}
