import type { ShapeGeom } from '../../core/sigil/types'

/** One paint contract for the studio, vector export, worker and cached images.
 * Bump version when a stroke, opacity or colour changes. */
export const SIGIL_APPEARANCE = Object.freeze({
  version: 'classic-9-original-pigments',
  areaOpacity: .32,
  inkToken: '--gold',
  ink: 'var(--gold)',
  brass: 'var(--gold)',
  selection: 'var(--ley)',
  fallbackInk: '#e8c47a',
  activeOpacity: .9,
  inactiveOpacity: .32,
  guideOpacity: .4,
  wardOpacity: .7,
  thumbActiveOpacity: .92,
  thumbInactiveOpacity: .3,
  thumbGuideOpacity: .35,
  thumbWardOpacity: .55,
  nestedOpacity: .55,
  nestedThumbOpacity: .5,
  nestedDepthOpacity: .8,
  nestedStroke: .85,
  studioStroke: 1.25,
  selectedStroke: 1.6,
  wardStroke: 1.6,
  thumbWardStroke: 1.2,
  gridOpacity: .045,
  pigment: Object.freeze({
    minLightness: .7,
    saturationScale: 1.1,
    width: 1.1,
    edgeWidth: 1.9,
    edgeOpacity: .73,
    coreWidth: .32,
    coreOpacity: .4,
    coreWhite: .35,
  }),
})

export const SIGIL_COLOR_TOKENS = ['--gold', '--ley', '--fire', '--earth', '--water', '--wind', '--steam', '--magma', '--thunder', '--dust', '--aether']

/** In the editor the face and selection inks can differ from the surrounding paper. */
export function studioColor(css: CSSStyleDeclaration, token: string): string {
  const face = token === '--gold' ? '--skin-draw' : token === '--ley' ? '--skin-select' : token
  return css.getPropertyValue(face).trim() || css.getPropertyValue(token).trim()
}

/** The silver plate supports dark engraving. Rays and protruding strokes also cross graphite. */
export const insideWard = (g: ShapeGeom) => g.extent <= 1 && g.family !== 'ray'
