import type { SigilDoc } from '../sigil/types'

export interface ParsedCommand {
  verb: string
  positional: string[]
  named: Record<string, string>
  /** Shape references written as #n (by seq). */
  refs: number[]
}

export interface CommandEnv {
  doc: SigilDoc
  selection: string[]
  unlocked(kind: 'prim' | 'construct', id: string): boolean
  /** Check the resulting primitives against the current trial, including earlier loop iterations. */
  canPlace?(doc: SigilDoc, prim: string, count?: number): boolean
  num(src: string): number | undefined
  paint?: import('../paint/types').PaintContext
  inscription?: boolean
  /** Saved generator reference eligible for embedding in the current draft. */
  canEmbed?(did: number): boolean
  /** Optional test input handler; deliberately absent from the command registry. */
  runTestCode?(src: string): boolean
  runTestCodeAsync?(src: string): Promise<boolean>
}

export interface CommandResult {
  doc?: SigilDoc
  select?: string[]
  /** i18n key for feedback, with params. */
  message?: { key: string; params?: Record<string, string | number> }
  ok: boolean
  action?: 'save' | 'undo' | 'redo' | 'fit' | 'clear'
}

/** A command handler can explain an expected restriction through localized feedback. */
export class CommandError extends Error {
  constructor(readonly feedback: NonNullable<CommandResult['message']>) { super(feedback.key) }
}

export interface CommandDef {
  id: string
  verbs: string[]
  /** Syntax hint shown in autocomplete, e.g. `tri r=0.5 rot=90`. */
  syntax: string
  descKey: string
  run(cmd: ParsedCommand, env: CommandEnv): CommandResult
}
