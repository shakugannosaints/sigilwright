/** One paint contract for the studio, vector export, worker and cached images.
 * Bump version when a stroke, opacity or material-facing colour changes. */
export const SIGIL_APPEARANCE = Object.freeze({
  version: 'workshop-1',
  ink: 'var(--ink)',
  brass: 'var(--gold)',
  selection: 'var(--ley)',
  fallbackInk: '#d7bd82',
  activeOpacity: .94,
  inactiveOpacity: .32,
  guideOpacity: .38,
  wardOpacity: .78,
  nestedOpacity: .55,
  nestedThumbOpacity: .5,
  nestedDepthOpacity: .8,
  nestedStroke: .85,
  studioStroke: 1.25,
  selectedStroke: 1.6,
  wardStroke: 1.6,
  thumbWardStroke: 1.2,
  gridOpacity: .035,
})

export const SIGIL_COLOR_TOKENS = ['--ink', '--gold', '--ley', '--fire', '--earth', '--water', '--wind', '--steam', '--magma', '--thunder', '--dust', '--aether']
