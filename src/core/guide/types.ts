import type { Game } from '../economy/game'

/** A contextual bubble pointing at a UI anchor (`data-guide="<anchor>"`). */
export interface GuideTip {
  anchor: string
  key: string
  params?: Record<string, string | number>
  /** Use inside when the anchor is a work area rather than a single control. */
  placement?: 'top' | 'bottom' | 'left' | 'right' | 'inside'
  /** Overrides the step's acknowledge button for this tip. */
  ack?: boolean
}

/** Snapshot of the world the guide reasons about. Supplied by the UI layer. */
export interface GuideCtx {
  game: Game
  view: string
  studio: {
    shapes: number
    hasCore: boolean
    hasCircum: boolean
    triSelected: boolean
    selection: number
  }
  /** Transient facts recorded by the UI: `undo`, `handle`, `ack:<step>` … */
  fact(name: string): boolean
}

/**
 * One step of the onboarding guide. Steps run in `order`; the first step whose
 * `done` is false is the current one. Completed steps are stored in the save.
 */
export interface GuideStepDef {
  id: string
  order: number
  /** Onboarding stage (1–4) the step belongs to; the goal bar shows progress within it. */
  stage?: number
  /** Goal line shown in the goal bar. */
  goalKey: string
  goalParams?(c: GuideCtx): Record<string, string | number>
  /** View where the step takes place; elsewhere the guide points at that view's tab. */
  view?: string
  done(c: GuideCtx): boolean
  /** Reaching this step's goal also completes every earlier step (lets returning players skip ahead). */
  milestone?: boolean
  tip?(c: GuideCtx): GuideTip | null
  /** The tip carries an acknowledge button that records the fact `ack:<id>`. */
  ack?: boolean
  /** Numeric progress shown beside the goal. */
  progress?(c: GuideCtx): { cur: number; max: number } | null
}
