const { spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { createInterface } = require('node:readline')

function createSteamBridge(executable, cwd) {
  let child, pending
  let queue = Promise.resolve()
  const decode = value => Buffer.from(value, 'hex').toString('utf8')

  function start() {
    const process = spawn(executable, [], { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    child = process
    const fail = error => {
      if (child !== process) return
      child = undefined
      pending?.(error)
      process.kill()
    }
    process.on('error', fail)
    process.stdin.on('error', fail)
    process.on('exit', () => fail(new Error('Steamworks helper exited')))
    createInterface({ input: process.stdout }).on('line', line => {
      if (child !== process) return
      try {
        const json = JSON.parse(line)
        if (json.errorHex || json.error) pending?.(new Error(json.error || decode(json.errorHex)))
        else pending?.(null, json.result)
      } catch (error) { fail(error) }
    })
  }

  function request(...args) {
    return new Promise((resolve, reject) => {
      if (!child) start()
      const timeout = setTimeout(() => {
        const process = child
        child = undefined
        finish(new Error('Steamworks helper timed out'))
        process?.kill()
      }, 30_000)
      const finish = (error, result) => {
        clearTimeout(timeout)
        pending = undefined
        if (error) reject(error)
        else resolve(result)
      }
      pending = finish
      child.stdin.write(args.join('\t') + '\n')
    })
  }

  const boardName = value => {
    if (typeof value !== 'string' || !/^sigilwright\.weekly\.[a-z0-9.-]{1,100}$/.test(value)) throw new Error('Invalid Steam board')
    return value
  }
  const int32 = n => Number.isInteger(n) && n >= -2147483648 && n <= 2147483647
  const validDetails = details => Array.isArray(details) && details.length <= 64 && details.every(int32)
  const withNames = page => ({
    total: page.total,
    rows: page.rows.map(({ nameHex, ...row }) => ({ ...row, name: decode(nameHex) })),
  })

  async function execute(op, value) {
    if (op === 'info') return request('info')
    if (op === 'achievements') {
      const { major, curios, extraCurios, melody } = value ?? {}
      if (![[major, 511], [curios, 2147483647], [extraCurios, 2047]].every(([n, max]) => int32(n) && n >= 0 && n <= max) ||
          typeof melody !== 'boolean') throw new Error('Invalid Steam achievement progress')
      await request('achievements', major, curios, extraCurios, Number(melody))
      return
    }
    if (op === 'download') {
      if (typeof value !== 'string' || !/^[1-9][0-9]{0,19}$/.test(value) || BigInt(value) > 0xffffffffffffffffn)
        throw new Error('Invalid Steam attachment')
      return decode(await request('download', value))
    }
    const name = boardName(value?.board)
    if (op === 'mine') return withNames(await request('mine', name)).rows[0] ?? null
    if (op === 'list') {
      const { from, to } = value
      if (!int32(from) || !int32(to) || from < 1 || to < from || to - from >= 100)
        throw new Error('Invalid Steam leaderboard page')
      return withNames(await request('list', name, from, to))
    }
    if (op === 'report' && name.endsWith('.reports') && validDetails(value.details) &&
        value.details.length > 0 && value.details.length % 5 === 0) {
      await request('upload', name, 'force', value.details.length / 5, ...value.details)
      return
    }
    if (op === 'submit' && !name.endsWith('.reports') && int32(value.score) && value.score > 0 &&
        validDetails(value.details) && value.details.length === 8 && typeof value.work === 'string') {
      const bytes = Buffer.from(value.work, 'utf8')
      if (bytes.length === 0 || bytes.length > 65536) throw new Error('Invalid work file')
      const current = (await request('mine', name)).rows[0]
      // The first eight words identify the work. Repairing an attachment keeps its original time.
      const matches = row => row?.score === value.score && row.details.slice(0, 8).join() === value.details.join()
      const same = matches(current)
      if (current?.score >= value.score && !same) return false
      if (same && current.attachment !== '0') {
        const attached = await request('download', current.attachment).catch(() => '')
        if (attached === bytes.toString('hex')) return false
      }
      const filename = 'weekly-' + randomUUID() + '.json'
      try {
        const attachment = await request('share', filename, bytes.toString('hex'))
        if (!same) {
          const { time } = await request('info')
          if (!int32(time) || time <= 0) throw new Error('Invalid Steam time')
          await request('upload', name, 'best', value.score, ...value.details, time)
        }
        const updated = (await request('mine', name)).rows[0]
        if (!matches(updated)) return false
        await request('attach', name, attachment)
        return true
      } finally {
        await request('discard', filename).catch(() => {})
      }
    }
    throw new Error('Invalid Steam operation')
  }

  return {
    run(op, value) {
      const result = queue.then(() => execute(op, value))
      queue = result.catch(() => {})
      return result
    },
    close() { child?.stdin.end() },
  }
}

module.exports = { createSteamBridge }
