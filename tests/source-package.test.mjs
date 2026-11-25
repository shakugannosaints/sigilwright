import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { unzipSync } from 'fflate'
import { packageSource } from '../scripts/source-package.mjs'

const base = resolve(process.platform === 'win32' ? 'F:/temp/codex' : tmpdir())
let directory, root, out
function git(...args) { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim() }
function write(path, content) {
  const destination = join(root, path)
  mkdirSync(dirname(destination), { recursive: true })
  writeFileSync(destination, content)
}

beforeEach(() => {
  mkdirSync(base, { recursive: true })
  directory = mkdtempSync(join(base, 'sigilwright-source-package-test-'))
  root = join(directory, 'repo'); out = join(directory, 'packages')
  mkdirSync(root)
  git('init', '--quiet')
  git('config', 'user.name', 'Source package test')
  git('config', 'user.email', 'source-package@example.invalid')
  git('config', 'core.autocrlf', 'false')
  write('package.json', JSON.stringify({ version: '0.1.1.5' }))
  for (const path of ['pnpm-lock.yaml', 'index.html', 'tsconfig.json', 'vite.config.ts', 'eslint.config.mjs', 'src/main.ts', 'scripts/manus-game-sharing/build.mjs', 'game-sharing.json', 'docs/deployment.md', 'AGENTS.md', 'README.md', 'template.json']) write(path, 'committed\n')
  for (const path of ['src/ui/styles/fonts/NotoSansSC.subset.woff2', 'assets/share/og.png', 'assets/share/favicon.png', 'public/audio/music.mp3']) write(path, Buffer.from([0, 128, 255, 10]))
  write('desktop/main.cjs', 'committed\n')
  write('src/runtime.txt', '中文\nsecond line\n')
  write('docs/reviews/expensive.json.gz', Buffer.from([255, 254]))
  write('docs/releases/0.1.1.5.md', 'release\n')
  write('tests/check.test.ts', 'test\n')
  write('tools/audit.mjs', 'audit\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'fixture')
})

afterEach(() => {
  const target = realpathSync(directory)
  if (!target.startsWith(realpathSync(base) + sep) || !target.includes('sigilwright-source-package-test-')) throw new Error('Unsafe test cleanup')
  rmSync(target, { recursive: true, force: true })
})

describe('committed source packages', () => {
  it('deploys every runtime resource and preserves the exact committed bytes', () => {
    const result = packageSource({ root, out })
    const files = unzipSync(readFileSync(result.archive))
    expect(result.standalone).toBe(true)
    expect(result.commit).toBe(git('rev-parse', 'HEAD'))
    expect(files['assets/share/og.png']).toEqual(new Uint8Array([0, 128, 255, 10]))
    expect(files['desktop/main.cjs']).toBeDefined()
    expect(files['public/audio/music.mp3']).toBeDefined()
    expect(files['src/ui/styles/fonts/NotoSansSC.subset.woff2']).toBeDefined()
    expect(files['scripts/manus-game-sharing/build.mjs']).toBeDefined()
    expect(Buffer.from(files['eslint.config.mjs']).toString()).toBe('committed\n')
    expect(files['docs/releases/0.1.1.5.md']).toBeDefined()
    for(const path of ['AGENTS.md','README.md','template.json'])expect(Buffer.from(files[path]).toString()).toBe('committed\n')
    expect(Object.keys(files).some(path => /^(docs\/reviews|tests|tools|\.git)\//.test(path))).toBe(false)
    for (const file of result.files) {
      const blob = execFileSync('git', ['-C', root, 'cat-file', 'blob', file.blob])
      expect(Buffer.from(files[file.path])).toEqual(blob)
    }
    expect(readFileSync(result.archive + '.sha256', 'utf8')).toContain(result.sha256)
    expect(packageSource({ root, out }).sha256).toBe(result.sha256)
  })

  it('syncs all source assets while reusing the separately installed runtime resources', () => {
    const result = packageSource({ root, out, mode: 'sync' })
    const files = unzipSync(readFileSync(result.archive))
    expect(result.standalone).toBe(false)
    expect(files['eslint.config.mjs']).toBeDefined()
    expect(files['src/ui/styles/fonts/NotoSansSC.subset.woff2']).toBeDefined()
    expect(files['public/audio/music.mp3']).toBeUndefined()
    expect(files['assets/share/og.png']).toBeUndefined()
  })

  it('retains the review inputs and development tools in the explicitly requested full package', () => {
    const result = packageSource({ root, out, mode: 'full' })
    const files = unzipSync(readFileSync(result.archive))
    expect(files['docs/reviews/expensive.json.gz']).toBeDefined()
    expect(files['tests/check.test.ts']).toBeDefined()
    expect(files['tools/audit.mjs']).toBeDefined()
  })

  it('rejects changed or untracked source rather than silently exporting an older checkpoint', () => {
    write('src/main.ts', 'new fix\n')
    expect(() => packageSource({ root, out })).toThrow('working changes')
    git('checkout', '--', 'src/main.ts')
    write('src/new.ts', 'new file\n')
    expect(() => packageSource({ root, out })).toThrow('working changes')
  })
})
