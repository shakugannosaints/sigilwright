import { useEffect, useRef } from 'react'

/**
 * Shared popover dismissal: outside press or Escape closes at once; leaving the
 * popover closes after a grace period, cancelled when the pointer comes back —
 * so a slow cursor can cross the gap between a trigger and its popover.
 * Pass null for click-open menus that stay open until selection or explicit dismissal.
 * Include portal-hosted tips when a menu contains help with clickable reference links.
 */
export function useDismiss<T extends HTMLElement = HTMLDivElement>(open: boolean, close: () => void, leaveMs: number | null = 450, includeTips = false) {
  const ref = useRef<T>(null)
  const timer = useRef<number | undefined>(undefined)
  const closeRef = useRef(close)
  closeRef.current = close
  const clear = () => { if (timer.current !== undefined) { window.clearTimeout(timer.current); timer.current = undefined } }
  useEffect(() => {
    if (!open) { clear(); return }
    const down = (e: PointerEvent) => {
      if (includeTips && e.target instanceof Element && e.target.closest('.tip')) return
      if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current()
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key); clear() }
  }, [open, includeTips])
  return {
    ref,
    onPointerEnter: clear,
    // A lifted finger also "leaves"; touch popovers close by an outside tap instead.
    onPointerLeave: (e?: { pointerType?: string }) => { if (!open || leaveMs === null || e?.pointerType === 'touch') return; clear(); timer.current = window.setTimeout(() => closeRef.current(), leaveMs) },
  }
}
