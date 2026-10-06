import base from '../../../../vite.config.ts'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { relative } from 'node:path'

// Reproduce unrelated failures with the old geometric implementation, while
// leaving the current economy, tests and working tree intact.
const root = fileURLToPath(new URL('../../../../', import.meta.url))
const paths = ['src/core/geometry/facts.ts', 'src/core/sigil/types.ts',
  ...['cores', 'structure', 'chapter2', 'chapter3', 'chapter4', 'chapter6'].map(n => `src/content/rules/${n}.ts`),
  'src/content/named/index.ts']
const sources = new Map(paths.map(path => [path, execFileSync('git', ['show', `ca129d4:${path}`], { cwd: root, encoding: 'utf8' })]))
export default async (environment: Parameters<typeof base>[0]) => {
  const config = await base(environment)
  return { ...config, plugins: [{ name: 'baseline-geometry', enforce: 'pre' as const, load(id: string) {
    return sources.get(relative(root, id.split('?')[0]).replaceAll('\\', '/'))
  } }, ...(config.plugins ?? [])], test: { ...config.test, maxWorkers: 2 } }
}
