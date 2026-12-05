import type { CSSProperties } from 'react'
import { useEffect, useMemo } from 'react'
import { useUI } from '../store'
import { readingZoomAfterWheel, wheelGesture } from './wheelGesture'
import './readingZoom.css'

/** Local content size; canvas coordinates, navigation and the global font preference stay independent. */
export function useReadingZoom(id: string) {
  const scale = useUI(s => s.settings.readingZoom[id] ?? 1)
  return useMemo(() => ({ 'data-reading-zoom': id, style: { '--reading-zoom': scale } as CSSProperties }), [id, scale])
}

function scrollParent(target: Element | null, axis: 'X' | 'Y'): Element | undefined {
  for (let el = target; el; el = el.parentElement) {
    const overflow = axis === 'X' ? el.scrollWidth > el.clientWidth + 1 : el.scrollHeight > el.clientHeight + 1
    if (overflow && /auto|scroll/.test(getComputedStyle(el)[axis === 'X' ? 'overflowX' : 'overflowY'])) return el
  }
}

/** Canvas listeners claim their events first. Unclaimed Ctrl-wheel must never reach browser zoom. */
export function installReadingWheel(root: Document = document): () => void {
  const onWheel = (event: WheelEvent) => {
    if (event.defaultPrevented) return
    const target = event.target instanceof Element ? event.target : null
    const region = target?.closest<HTMLElement>('[data-reading-zoom]')
    const id = region?.dataset.readingZoom
    const gesture = wheelGesture(event, root.documentElement.clientHeight, id === 'page.album')
    if (gesture.zoom) {
      event.preventDefault()
      if (!id) return
      const state = useUI.getState(), previous = state.settings.readingZoom[id] ?? 1
      const scale = readingZoomAfterWheel(previous, gesture.delta)
      if (scale === previous) return
      const scroller = scrollParent(target, 'Y'), before = target?.getBoundingClientRect()
      const fraction = before ? (event.clientY - before.top) / Math.max(1, before.height) : 0
      state.setSettings({ readingZoom: { ...state.settings.readingZoom, [id]: scale } })
      if (scroller && before) requestAnimationFrame(() => {
        if (!target?.isConnected || !scroller.isConnected) return
        const after = target.getBoundingClientRect(), bounds = scroller.getBoundingClientRect()
        // Preserve the paragraph/card beneath the cursor even inside a zoomed panel.
        const pixelsPerUnit = bounds.height / Math.max(1, (scroller as HTMLElement).offsetHeight)
        scroller.scrollTop += (after.top + fraction * after.height - event.clientY) / pixelsPerUnit
      })
    } else if (event.shiftKey && gesture.dx) {
      // Tables, tab strips and code blocks have their own horizontal scroll area.
      const scroller = scrollParent(target, 'X')
      if (scroller) {
        scroller.scrollLeft += gesture.dx
        event.preventDefault()
      }
    }
  }
  root.addEventListener('wheel', onWheel, { passive: false })
  return () => root.removeEventListener('wheel', onWheel)
}

export function useReadingWheel() { useEffect(() => installReadingWheel(), []) }
