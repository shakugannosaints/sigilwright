/**
 * Contrast checker for the colour tokens in src/ui/styles/base.css (R6 · B5).
 * Text tokens are composited over the panel glass, which is itself composited over the page background,
 * then measured with the WCAG 2 relative-luminance ratio.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

type RGBA = [number, number, number, number]

export function readTokens(css = readFileSync(fileURLToPath(new URL('../../src/ui/styles/base.css', import.meta.url)), 'utf8')): Record<string, string> {
  const out: Record<string, string> = {}
  // Apply both root declaration lists in source order, before any nested component rules.
  for (const block of css.matchAll(/^:root(?::not\(\[data-skin\]\))?\s*\{([^{}]*)/gm)) {
    for (const m of block[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  }
  return out
}

export function parseColor(v: string): RGBA {
  const h = v.match(/^#([0-9a-f]{6})$/i)
  if (h) { const n = parseInt(h[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1] }
  const r = v.match(/^rgba?\(([^)]+)\)$/)
  if (r) { const p = r[1].split(',').map(x => parseFloat(x)); return [p[0], p[1], p[2], p[3] ?? 1] }
  throw new Error(`unsupported colour ${v}`)
}

export function over(fg: RGBA, bg: RGBA): RGBA {
  const a = fg[3]
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1]
}

function lum([r, g, b]: RGBA): number {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}

export function ratio(a: RGBA, b: RGBA): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

/** Minimum ratios: functional text (text-0…2, accents) 4.5:1; hints and placeholders (text-3) 3:1. text-deco is decoration only. */
export const TIERS: Record<string, number> = {
  'text-0': 4.5, 'text-1': 4.5, 'gold': 4.5, 'ley': 4.5, 'warn': 4.5,
  'text-2': 4.5, 'text-3': 3, 'desk-brass': 4.5, 'desk-focus': 4.5,
}

export function report(tokens = readTokens()) {
  const color = (key: string): RGBA => {
    const value = tokens[key], alias = value.match(/^var\(--([\w-]+)\)$/)
    return alias ? color(alias[1]) : parseColor(value)
  }
  const page = color('bg-0')
  const surfaces: Record<string, RGBA> = { page }
  for (const name of ['glass', 'glass-2', 'glass-hi']) surfaces[name] = over(color(name), page)
  for (const name of ['gold-a1', 'gold-a2']) surfaces[`glass+${name}`] = over(color(name), surfaces.glass)
  const rows: { token: string; surface: string; ratio: number; min: number; ok: boolean }[] = []
  for (const [tok, min] of Object.entries(TIERS)) {
    for (const [name, bg] of Object.entries(surfaces)) {
      const r = ratio(over(color(tok), bg), bg)
      rows.push({ token: tok, surface: name, ratio: +r.toFixed(2), min, ok: r >= min })
    }
  }
  return rows
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const r of report()) console.log(`${r.ok ? 'ok ' : 'LOW'} ${r.token.padEnd(8)} on ${r.surface.padEnd(8)} ${r.ratio.toFixed(2)} (≥ ${r.min})`)
}
