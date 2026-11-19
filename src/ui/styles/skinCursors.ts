// The native cursor keeps its original path, hotspot and system fallback.
const drawings = import.meta.glob<string>('./cursors/*.svg', { eager: true, query: '?raw', import: 'default' })

export function installSkinCursors() {
  const root = document.documentElement, palette = getComputedStyle(root)
  const nav = palette.getPropertyValue('--skin-nav').trim()
  const accent = palette.getPropertyValue('--skin-accent').trim()
  const inks: Record<string, string> = {
    '#171c2d': nav, '#172731': nav, '#080b14': '#151619', '#357d88': nav, '#e8c47a': accent, '#6fe3ff': '#f4f3eb',
  }
  const properties = Object.entries(drawings).map(([path, svg]) => {
    const name = path.slice(path.lastIndexOf('/') + 1, -4)
    const image = svg.replace(/#[a-f\d]{6}/gi, hex => inks[hex] ?? hex)
    const property = `--skin-cursor-${name}`
    root.style.setProperty(property, `url("data:image/svg+xml,${encodeURIComponent(image)}")`)
    return property
  })
  return () => { for (const property of properties) root.style.removeProperty(property) }
}
