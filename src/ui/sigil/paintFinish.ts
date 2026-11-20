import type { Skin } from '../skin'

export function lightPaintGround(skin: Skin, surface: 'studio' | 'preview') {
  return skin === 'brass' || skin === (surface === 'studio' ? 'obsidian' : 'blueprint')
}

/** Lift weak washes on paper and silver. Clear and full-strength paint keep their original appearance. */
export function fillStrength(strength: number, paper: boolean) {
  return paper ? strength + 1.5 * strength * (1 - strength) ** 2 : strength
}
