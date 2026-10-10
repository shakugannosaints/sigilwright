/** One paint contract for the studio, vector export, worker and cached images.
 * Bump version when a stroke, opacity or colour changes. */
export const SIGIL_APPEARANCE = Object.freeze({
  version: 'classic-5',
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
    width: 1.25,
    coreWidth: .4,
    coreOpacity: .58,
    coreWhite: .35,
    // Bounded screen-space layers approximate a soft halo without blur filters.
    halo: [[5.2, .018], [3.8, .035], [2.7, .055]] as const,
  }),
})

export const SIGIL_COLOR_TOKENS = ['--gold', '--ley', '--fire', '--earth', '--water', '--wind', '--steam', '--magma', '--thunder', '--dust', '--aether']
