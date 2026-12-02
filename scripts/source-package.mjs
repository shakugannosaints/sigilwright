// Export committed source for deployment; never copies node_modules or local credentials.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const modes = ['deploy', 'sync', 'full']
const sourcePaths = [
  'src', 'desktop', 'scripts', 'docs/releases', 'docs/deployment.md',
  '.gitignore', 'AGENTS.md', 'LICENSE', 'README.md', 'template.json', 'CHANGELOG.md', 'SOURCE_PACKAGE.md', 'game-sharing.json',
  'index.html', 'package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.ts', 'eslint.config.mjs',
]
const defaultOutput = () => join(process.platform === 'win32' ? 'F:/temp/codex' : tmpdir(), 'sigilwright-packages')
const sha256 = data => createHash('sha256').update(data).digest('hex')

function git(root, args) {
  return execFileSync('git', ['-C', root, '-c', 'core.autocrlf=false', ...args], { maxBuffer: 16 * 1024 * 1024 })
}

function treeFiles(root, commit, paths = []) {
  return git(root, ['ls-tree', '-r', '-z', '--long', commit, '--', ...paths]).toString('utf8')
    .split('\0').filter(Boolean).map(entry => {
      const separator = entry.indexOf('\t')
      const [mode, kind, blob, bytes] = entry.slice(0, separator).trim().split(/\s+/)
      if (kind !== 'blob' || !['100644', '100755'].includes(mode)) throw new Error('Unsupported source entry: ' + entry)
      return { path: entry.slice(separator + 1), blob, bytes: Number(bytes) }
    })
}

export function packageSource({ root = process.cwd(), out = defaultOutput(), mode = 'deploy' } = {}) {
  if (!modes.includes(mode)) throw new Error('Package mode must be deploy, sync or full')
  root = resolve(root)
  out = resolve(out)
  // A release must describe an actual checkpoint, rather than silently omit new fixes.
  if (git(root, ['status', '--porcelain', '--untracked-files=normal']).toString().trim()) {
    throw new Error('Commit or preserve the working changes before packaging HEAD')
  }
  const commit = git(root, ['rev-parse', '--verify', 'HEAD']).toString().trim()
  const { version } = JSON.parse(git(root, ['show', `${commit}:package.json`]).toString('utf8'))
  if (typeof version !== 'string' || !/^\d+(?:\.\d+){2,3}$/.test(version)) throw new Error('Invalid release version')
  const committedFiles = treeFiles(root, commit)
  const under = (file, path) => file.path === path || file.path.startsWith(path + '/')
  const paths = mode === 'full' ? [] : [...sourcePaths, ...(mode === 'deploy' ? ['public', 'assets'] : [])]
    .filter(path => committedFiles.some(file => under(file, path)))
  const files = mode === 'full' ? committedFiles : committedFiles.filter(file => paths.some(path => under(file, path)))
  const names = new Set(files.map(file => file.path))
  for (const required of ['package.json', 'pnpm-lock.yaml', 'index.html', 'tsconfig.json', 'vite.config.ts', 'src/main.ts', 'scripts/manus-game-sharing/build.mjs']) {
    if (!names.has(required)) throw new Error('Missing build source: ' + required)
  }
  if (mode === 'deploy') {
    for (const required of ['game-sharing.json', 'assets/share/og.png', 'assets/share/favicon.png']) {
      if (!names.has(required)) throw new Error('Missing deployment resource: ' + required)
    }
  }
  const suffix = mode === 'full' ? '' : '-' + mode
  const stem = `sigilwright-${version}-source${suffix}-${commit.slice(0, 7)}`
  mkdirSync(out, { recursive: true })
  const archive = join(out, stem + '.zip')
  const temporary = join(out, `.${stem}-${process.pid}.zip`)
  try {
    git(root, ['archive', '--format=zip', '-o', temporary, commit, '--', ...paths])
    const checksum = sha256(readFileSync(temporary))
    if (existsSync(archive)) {
      if (sha256(readFileSync(archive)) !== checksum) throw new Error('A different archive already exists: ' + archive)
      rmSync(temporary)
    } else renameSync(temporary, archive)
    writeFileSync(archive + '.sha256', `${checksum}  ${basename(archive)}\n`)
    const manifest = {
      version, commit, mode, sha256: checksum,
      archiveBytes: statSync(archive).size,
      sourceBytes: files.reduce((sum, file) => sum + file.bytes, 0),
      fileCount: files.length,
      standalone: mode !== 'sync',
      files,
    }
    writeFileSync(join(out, stem + '.manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    return { archive, ...manifest }
  } finally {
    if (existsSync(temporary)) rmSync(temporary)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2).filter(arg => arg !== '--'),
      options: { mode: { type: 'string', default: 'deploy' }, out: { type: 'string' } },
    })
    const { archive, fileCount, sourceBytes, archiveBytes } = packageSource(values)
    console.log(`${archive}\n${fileCount} files, source ${(sourceBytes / 1048576).toFixed(2)} MiB, zip ${(archiveBytes / 1048576).toFixed(2)} MiB\nSHA-256 and Git blob manifest written alongside the archive`)
  } catch (error) {
    console.error('source:package: ' + error.message)
    process.exitCode = 1
  }
}
