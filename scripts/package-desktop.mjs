import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
const { platform, arch } = process
const windows = platform === 'win32'
const mac = platform === 'darwin'
if ((!windows && !mac && platform !== 'linux') || !['x64', 'arm64'].includes(arch)) {
  throw new Error(`Unsupported desktop target: ${platform}-${arch}`)
}
const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../', import.meta.url))
const { version } = require('../package.json')
const executable = require('electron')
const { values, positionals: [destination] } = parseArgs({
  allowPositionals: true,
  options: { 'steam-sdk': { type: 'string' } },
})
const sdk = values['steam-sdk'] && resolve(values['steam-sdk'])
if (sdk && !mac && arch !== 'x64') throw new Error('Steamworks builds for Windows and Linux require x64')
const variant = `${sdk ? 'steam-' : ''}${windows ? 'win' : platform}-${arch}`
const outputParent = windows && existsSync('F:/temp/codex') ? 'F:/temp/codex' : tmpdir()
const target = destination ? resolve(destination) : mkdtempSync(join(outputParent, `Sigilwright-${version}-${variant}-`))
if (destination) mkdirSync(target)
const bundle = mac ? join(target, 'Sigilwright.app') : target
const contents = mac ? join(bundle, 'Contents') : bundle
const resources = join(contents, mac ? 'Resources' : 'resources')
const electronRoot = mac ? resolve(dirname(executable), '../..') : dirname(executable)
if (mac) execFileSync('/usr/bin/ditto', [electronRoot, bundle])
else cpSync(electronRoot, bundle, { recursive: true, verbatimSymlinks: true })
const app = join(resources, 'app')
const desktop = join(app, 'desktop')
mkdirSync(desktop, { recursive: true })
cpSync(join(root, 'desktop'), desktop, { recursive: true, filter: path => !path.endsWith('.cpp') })
cpSync(join(root, 'dist'), join(app, 'dist'), { recursive: true })
copyFileSync(join(root, 'LICENSE'), join(app, 'LICENSE'))
writeFileSync(join(app, 'package.json'), JSON.stringify({
  name: 'sigilwright', productName: 'Sigilwright', version, license: 'AGPL-3.0-only', main: 'desktop/main.cjs',
}))

const steam = mac ? join(contents, 'MacOS') : join(resources, 'steam')
const steamLib = mac ? 'libsteam_api.dylib' : 'libsteam_api.so'
if (sdk) {
  if (windows) {
    mkdirSync(steam)
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'scripts', 'build-steam-helper.ps1'),
      '-SteamworksSdk', sdk, '-Destination', steam], { stdio: 'inherit' })
  } else {
    mkdirSync(steam, { recursive: true })
    const library = join(steam, steamLib)
    copyFileSync(join(sdk, 'redistributable_bin', mac ? 'osx' : 'linux64', steamLib), library)
    const flags = mac ? ['-mmacosx-version-min=13.0'] : ['-pthread', '-Wl,-rpath,$ORIGIN']
    execFileSync('c++', ['-std=c++17', '-O2', ...flags, '-I', join(sdk, 'public'),
      join(root, 'desktop', 'steam-helper.cpp'), library, '-o', join(steam, 'SigilwrightSteam')], { stdio: 'inherit' })
  }
}

if (windows) {
  const { rcedit } = await import('rcedit')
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
} else if (mac) {
  const plist = join(contents, 'Info.plist')
  for (const notice of ['LICENSE', 'LICENSES.chromium.html']) {
    const source = join(dirname(electronRoot), notice)
    if (existsSync(source)) copyFileSync(source, join(resources, notice))
  }
  const icon = readFileSync(join(desktop, 'icon.png'))
  const iconHeader = Buffer.alloc(16)
  iconHeader.write('icns')
  iconHeader.writeUInt32BE(iconHeader.length + icon.length, 4)
  iconHeader.write('ic08', 8)
  iconHeader.writeUInt32BE(8 + icon.length, 12)
  writeFileSync(join(resources, 'Sigilwright.icns'), Buffer.concat([iconHeader, icon]))
  renameSync(join(contents, 'MacOS', 'Electron'), join(contents, 'MacOS', 'Sigilwright'))
  for (const [key, value] of Object.entries({
    CFBundleIdentifier: 'games.sigilwright.desktop',
    CFBundleName: 'Sigilwright',
    CFBundleExecutable: 'Sigilwright',
    CFBundleIconFile: 'Sigilwright.icns',
    CFBundleShortVersionString: version.split('.').slice(0, 3).join('.'),
  })) {
    execFileSync('/usr/bin/plutil', ['-replace', key, '-string', value, plist])
  }
  const frameworks = join(contents, 'Frameworks')
  const embedded = readdirSync(frameworks).sort()
  const sign = (path, preserveEntitlements = false) => {
    const metadata = preserveEntitlements ? ['--preserve-metadata=entitlements,flags'] : []
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', ...metadata, path], { stdio: 'inherit' })
  }
  // Sign embedded code before sealing the outer application bundle.
  for (const name of embedded.filter(name => name.endsWith('.framework'))) sign(join(frameworks, name))
  for (const name of embedded.filter(name => name.endsWith('.app'))) sign(join(frameworks, name), true)
  if (sdk) {
    sign(join(steam, steamLib))
    sign(join(steam, 'SigilwrightSteam'))
  }
  sign(bundle, true)
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', bundle], { stdio: 'inherit' })
} else {
  renameSync(join(target, 'electron'), join(target, 'sigilwright'))
}
console.log(target)
