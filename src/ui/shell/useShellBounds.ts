import { useLayoutEffect } from 'react'

/** Fixed overlays share physical header bounds, including wrapped resources and save warnings. */
export function useShellBounds(layout: string) {
  useLayoutEffect(() => {
    const headers = [...document.querySelectorAll<HTMLElement>('.topbar, .resource-bar, .save-health')]
    const update = () => document.body.style.setProperty('--shell-header-bottom', `${Math.max(0, ...headers.map(header => header.getBoundingClientRect().bottom))}px`)
    update()
    const observer = new ResizeObserver(update)
    for (const header of headers) observer.observe(header)
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); window.removeEventListener('resize', update); document.body.style.removeProperty('--shell-header-bottom') }
  }, [layout])
}
