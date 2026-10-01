import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { Icon, type IconName } from './Icon'
import { sfx } from '../audio/sfx'
import { noteMenuOpened } from './touch'

export interface MenuItem {
  label: string
  icon?: IconName
  /** Shortcut or gesture shown on the right, e.g. "Del" or "双击". */
  hint?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}
export type MenuEntry = MenuItem | 'sep'

interface MenuState {
  menu: { x: number; y: number; title?: string; items: MenuEntry[]; n: number } | null
  open: (x: number, y: number, items: MenuEntry[], title?: string) => void
  close: () => void
}
export const useContextMenu = create<MenuState>(set => ({
  menu: null,
  open: (x, y, items, title) => { noteMenuOpened(); set(s => ({ menu: { x, y, items, title, n: (s.menu?.n ?? 0) + 1 } })) },
  close: () => set({ menu: null }),
}))
export const openContextMenu = (x: number, y: number, items: MenuEntry[], title?: string) => useContextMenu.getState().open(x, y, items, title)

/** Single app-wide context menu, rendered once in the shell. */
export function ContextMenuHost() {
  const menu = useContextMenu(s => s.menu)
  const close = useContextMenu(s => s.close)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    if (!menu || !ref.current) { setPos(null); return }
    const r = ref.current.getBoundingClientRect()
    const x = Math.min(menu.x, window.innerWidth - r.width - 8)
    const y = menu.y + r.height > window.innerHeight - 8 ? Math.max(8, menu.y - r.height) : menu.y
    setPos({ x: Math.max(8, x), y })
  }, [menu])
  useEffect(() => {
    if (!menu) return
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    const off = () => close()
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('wheel', off, { passive: true })
    window.addEventListener('blur', off)
    window.addEventListener('resize', off)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('wheel', off)
      window.removeEventListener('blur', off)
      window.removeEventListener('resize', off)
    }
  }, [menu, close])
  if (!menu) return null
  return (
    <div ref={ref} key={menu.n} className="ctx-menu panel" role="menu"
      style={{ left: pos?.x ?? menu.x, top: pos?.y ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      onContextMenu={e => e.preventDefault()}>
      {menu.title && <div className="ctx-title">{menu.title}</div>}
      {menu.items.map((it, i) => it === 'sep'
        ? <div key={i} className="ctx-sep" />
        : (
          <button key={i} role="menuitem" className={`ctx-item ${it.danger ? 'danger' : ''}`} disabled={it.disabled}
            onClick={() => { close(); sfx('tap'); it.onSelect() }}>
            <span className="ctx-ic">{it.icon && <Icon name={it.icon} size={14} />}</span>
            <span className="ctx-label">{it.label}</span>
            {it.hint && <span className="ctx-hint kbd">{it.hint}</span>}
          </button>
        ))}
    </div>
  )
}

/**
 * The browser's own menu is kept only where it helps: text fields (copy / paste).
 * Everywhere else, surfaces either open their own menu or use right-drag, so the
 * default menu is suppressed.
 */
export function useSuppressNativeMenu() {
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
    }
    document.addEventListener('contextmenu', on)
    return () => document.removeEventListener('contextmenu', on)
  }, [])
}
