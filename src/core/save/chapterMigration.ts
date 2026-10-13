import { needsGraduationMigration } from './retiredStage'

/** Keep the original bytes before either chapter migration or retired-stage replacement. */
export function needsChapterMigrationBackup(raw: unknown): boolean {
  const s = raw as { schema?: number; flags?: Record<string, number> }
  return needsGraduationMigration(s) || Number(s.schema ?? 1) < 16 && !s.flags?.['fix.dimensionChapters']
}
