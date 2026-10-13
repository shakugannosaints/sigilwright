import type { Game } from '../economy/game'
import type { SigilDoc } from '../sigil/types'
import type { InkId } from './types'
import { FUSIONS } from '../sigil/types'

export const N0_STUDIES = ['r.boundary.scale', 'r.boundary.precision', 'r.boundary.feedback', 'r.boundary.recursion', 'r.boundary.anchor']
export const inInkWorld = (_g: Game) => false
export const inkCoverage = (g: Game) => .1 * (1 + .25 * g.researchLevel('r.ink.efficiency'))
export function inkContext(g: Game) {
  return inInkWorld(g) ? {
    coverage:inkCoverage(g), power:1+.15*g.researchLevel('r.ink.power'),
    similar:g.hasResearch('r.ink.similar'), opposite:g.hasResearch('r.ink.opposite'), geometry:g.hasResearch('r.ink.processing'),
    processingStage:g.hasResearch('r.ink.correspondence')?6:g.hasResearch('r.ink.hierarchy')?5:g.hasResearch('r.ink.envelope')?4
      :g.hasResearch('r.ink.coordination')?3:g.hasResearch('r.ink.domains')?2:g.hasResearch('r.ink.processing')?1:0,
    processingMethods:g.hasResearch('r.ink.arrays')?4:g.hasResearch('r.ink.junctions')?3:g.hasResearch('r.ink.closed')?2:g.hasResearch('r.ink.contour')?1:0,
    processingSpatial:g.hasResearch('r.ink.multicentre')?4:g.hasResearch('r.ink.holeCorrespondence')?3:g.hasResearch('r.ink.weaving')?2:g.hasResearch('r.ink.rooms')?1:0,
  } : undefined
}
export const inkUnlocked = (g: Game, id: InkId) => inInkWorld(g) && g.hasResearch(`r.ink.${id in FUSIONS ? 'mixer' : id}`)
// Compatibility signatures for historical fixtures; the retired entry has no behavior.
export function validN0(_g: Game, _id: string, _doc: SigilDoc): boolean { return false }
export function enterN0(_g: Game, _id: string): void {}
