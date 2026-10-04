import Decimal from 'break_eternity.js'

/** Explicit training-file provenance; current saves do not determine old prices. */
export function readPriceProfile(value, fallback) {
  const profile = value ? value.split(',').map(Number) : fallback
  if (profile.length !== 6 || profile.some(n => !Number.isSafeInteger(n) || n < 1)) throw new Error('Invalid source step profile')
  return profile
}

export function subdividePrices(id, rows, sourceProfile, targetProfile) {
  const course = /^r\.course\.(\d+)\./.exec(id)
  if (!course && !/^r\.album\./.test(id)) throw new Error(`Unsupported observation ${id}`)
  const index = course ? Number(course[1]) - 1 : 5
  const ratio = targetProfile[index] / sourceProfile[index]
  if (!Number.isSafeInteger(ratio) || ratio < 1 || rows.length > sourceProfile[index])
    throw new Error(`Unsupported price subdivision ${id}: ${sourceProfile[index]} → ${targetProfile[index]}`)
  const expanded = rows.flatMap(row => Array.from({ length: ratio }, () => row ?
    Object.fromEntries(Object.entries(row).map(([currency, value]) => [currency, new Decimal(value).div(ratio).floor().toString()])) : null))
  for (let l = 0; l < rows.length; l++) if (rows[l]) for (const [currency, value] of Object.entries(rows[l])) {
    const bill = expanded.slice(l * ratio, (l + 1) * ratio).reduce((sum, row) => sum.add(row[currency]), new Decimal(0))
    if (bill.sub(value).abs().div(new Decimal(value).max(1)).gt('1e-10')) throw new Error(`Subdivision bill drift ${id}:${currency}:${l}`)
  }
  return expanded
}
