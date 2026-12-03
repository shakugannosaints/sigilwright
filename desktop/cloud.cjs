const { mkdir, open, rename, unlink, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { promisify } = require('node:util')
const { gzip, gunzip } = require('node:zlib')

const zip = promisify(gzip)
const unzip = promisify(gunzip)
const maxBytes = 112 * 1024 * 1024
const maxCompressedBytes = 32 * 1024 * 1024

function createCloud(directory) {
  const file = slot => join(directory, `slot-${slot}.json.gz`)
  return async (op, slot, value) => {
    if (![1, 2, 3].includes(slot)) throw new Error('Invalid cloud save slot')
    const path = file(slot)
    if (op === 'read') {
      let handle
      try { handle = await open(path, 'r') }
      catch (error) { if (error.code === 'ENOENT') return null; throw error }
      try {
        if ((await handle.stat()).size > maxCompressedBytes) throw new Error('Cloud save exceeds the compressed size limit')
        const data = await handle.readFile()
        return (await unzip(data, { maxOutputLength: maxBytes })).toString('utf8')
      } finally { await handle.close() }
    }
    if (op === 'write' && typeof value === 'string' && Buffer.byteLength(value) <= maxBytes) {
      await mkdir(directory, { recursive: true })
      const data = await zip(value, { level: 3 })
      if (data.length > maxCompressedBytes) throw new Error('Cloud save exceeds the compressed size limit')
      const temporary = path + '.tmp'
      try {
        await writeFile(temporary, data, { flush: true })
        await rename(temporary, path)
      } finally { await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error }) }
      return
    }
    throw new Error('Invalid cloud save operation')
  }
}

module.exports = { createCloud }
