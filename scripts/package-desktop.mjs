import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rcedit } from 'rcedit'

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('Build the Windows x64 package on Windows x64')
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const { version } = require('../package.json')
const executable = require('electron')
const { values, positionals: [destination] } = parseArgs({
  allowPositionals: true,
  options: { 'steam-sdk': { type: 'string' }, spacewar: { type: 'boolean' } },
})
if (values.spacewar && !values['steam-sdk']) throw new Error('--spacewar requires --steam-sdk')
const variant = values.spacewar ? 'spacewar-x64' : 'win-x64'
const target = destination ? resolve(destination) : mkdtempSync(`F:/temp/codex/Sigilwright-${version}-${variant}-`)
if (!values.spacewar && existsSync(join(target, 'steam_appid.txt'))) throw new Error('Choose a new output directory for a release package')
if (destination) mkdirSync(target)
cpSync(dirname(executable), target, { recursive: true })
const app = join(target, 'resources', 'app')
const desktop = join(app, 'desktop')
mkdirSync(desktop, { recursive: true })
cpSync(join(root, 'desktop'), desktop, { recursive: true, filter: path => !path.endsWith('.cpp') })
cpSync(join(root, 'dist'), join(app, 'dist'), { recursive: true })
writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'sigilwright', productName: 'Sigilwright', version, main: 'desktop/main.cjs' }))
const icon = readFileSync(join(desktop, 'icon.png'))
const header = Buffer.alloc(22)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
const width = icon.readUInt32BE(16), height = icon.readUInt32BE(20)
if (width > 256 || height > 256) throw new Error('The desktop icon must fit within 256 × 256')
header[6] = width % 256
header[7] = height % 256
header.writeUInt16LE(1, 10)
header.writeUInt16LE(32, 12)
header.writeUInt32LE(icon.length, 14)
header.writeUInt32LE(header.length, 18)
writeFileSync(join(desktop, 'icon.ico'), Buffer.concat([header, icon]))
renameSync(join(target, 'electron.exe'), join(target, 'Sigilwright.exe'))
renameSync(join(target, 'electron_wer.dll'), join(target, 'Sigilwright_wer.dll'))
await rcedit(join(target, 'Sigilwright.exe'), {
  icon: join(desktop, 'icon.ico'), 'file-version': version, 'product-version': version,
  'version-string': { ProductName: 'Sigilwright', FileDescription: 'Sigilwright', OriginalFilename: 'Sigilwright.exe' },
})
if (values['steam-sdk']) {
  const steam = join(target, 'resources', 'steam')
  mkdirSync(steam)
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'scripts', 'build-steam-helper.ps1'),
    '-SteamworksSdk', resolve(values['steam-sdk']), '-Destination', steam], { stdio: 'inherit' })
  if (values.spacewar) writeFileSync(join(target, 'steam_appid.txt'), '480\n')
}
console.log(target)
