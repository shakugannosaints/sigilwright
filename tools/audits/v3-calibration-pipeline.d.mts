/** Runtime guard for external JSON evidence. Throws when evidence is incomplete. */
export function assertTraining(report: unknown, input: unknown): void
export function assertCacheReplay(before: unknown, after: unknown, trainingSources: Record<string, string>, currentSources: Record<string, string>): Record<string, { before: string; after: string }>
export function assertPeakReplay(before: unknown, after: unknown, trainingSources: Record<string, string>, currentSources: Record<string, string>): Record<string, { before: string; after: string }>
export function main(args?: string[]): Promise<void>
