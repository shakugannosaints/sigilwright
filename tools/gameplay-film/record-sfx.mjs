// Reprint the game's own Web Audio voices without a device, a save, or a running server.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import ts from 'typescript'

const here = path.dirname(fileURLToPath(import.meta.url))
const output = path.resolve(process.argv[2] || path.join(here, 'assets/audio'))
const source = await readFile(path.join(here, '../../src/ui/audio/sfx.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  for (const [name, seconds] of [['connect', 1.6], ['star', 3.2], ['resonate-six', 2.7]]) {
    const page = await browser.newPage()
    const channels = await page.evaluate(async ({ source, name, seconds }) => {
      // Only the game's generated room impulse uses randomness. Repeat the same room on every take.
      let seed = 42017
      Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296)
      const ac = new OfflineAudioContext(2, Math.round(seconds * 48000), 48000)
      Object.defineProperty(ac, 'resume', { value: async () => {} })
      Object.defineProperty(window, 'AudioContext', { value: class { constructor() { return ac } } })
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
      const game = await import(url)
      if (name === 'resonate-six') game.resonate(6)
      else game.sfx(name)
      const buffer = await ac.startRendering()
      URL.revokeObjectURL(url)
      return [0, 1].map(i => {
        const pcm = Int16Array.from(buffer.getChannelData(i), v => Math.round(v * 32767))
        const bytes = new Uint8Array(pcm.buffer)
        const chunks = []
        for (let at = 0; at < bytes.length; at += 8192) chunks.push(String.fromCharCode(...bytes.subarray(at, at + 8192)))
        return btoa(chunks.join(''))
      })
    }, { source: outputText, name, seconds })
    await page.close()
    const [left, right] = channels.map(s => Buffer.from(s, 'base64'))
    const wav = Buffer.alloc(44 + left.length * 2)
    wav.write('RIFF', 0)
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(2, 22)
    wav.writeUInt32LE(48000, 24)
    wav.writeUInt32LE(192000, 28)
    wav.writeUInt16LE(4, 32)
    wav.writeUInt16LE(16, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    for (let i = 0; i < left.length; i += 2) {
      wav.writeInt16LE(left.readInt16LE(i), 44 + i * 2)
      wav.writeInt16LE(right.readInt16LE(i), 46 + i * 2)
    }
    await writeFile(path.join(output, name + '.wav'), wav)
    console.log(name, seconds + ' s')
  }
} finally {
  await browser.close()
}
