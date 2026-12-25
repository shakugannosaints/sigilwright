import Decimal from 'break_eternity.js'

export { Decimal }
export type DecimalSource = Decimal | number | string
export const D = (x: DecimalSource): Decimal => new Decimal(x)

export type NumberFormat = 'standard' | 'scientific' | 'chinese'

/** Player's chosen notation; every formatter defaults to it so all displays agree. */
let current: NumberFormat = 'scientific'
export function setNumberFormat(f: NumberFormat): void { current = f }
export function numberFormatNow(): NumberFormat { return current }
const EN_UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc']
const ZH_UNITS = ['', '万', '亿', '兆', '京', '垓', '秭', '穰', '沟', '涧', '正', '载']

function trimFixed(x: number, digits: number): string {
  const s = x.toFixed(digits)
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

/** Format a small plain number with adaptive precision. */
function plain(x: number, maxDigits = 2): string {
  const ax = Math.abs(x)
  if (ax === 0) return '0'
  if (ax < 0.01) return x.toExponential(1)
  if (ax < 10) return trimFixed(x, maxDigits)
  if (ax < 100) return trimFixed(x, Math.min(1, maxDigits))
  return Math.round(x).toString()
}

// Beyond the named units, keep grouping by four or three digits, e.g. 1.2万³⁰.
function grouped(a: Decimal, format: 'chinese' | 'standard'): string {
  const units = format === 'chinese' ? ZH_UNITS : EN_UNITS
  const step = format === 'chinese' ? 4 : 3
  const power = a.log10().div(step)
  if (power.abs().gte(1e6)) return `${units[1]}^(${fmt(power, format)})`
  let tier = Math.floor(power.toNumber())
  const m = a.div(Decimal.pow(10, tier * step)).toNumber()
  let text = trimFixed(m, m < 10 ? 2 : m < 100 ? 1 : 0)
  if (Number(text) === 10 ** step) {
    text = '1'
    tier++
  }
  const suffix = units[tier] ?? units[1] + String(tier).replace(/[-0-9]/g, c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])
  return text + suffix
}

/** Format a value for display. `fine` keeps extra digits for small values (rates). */
export function fmt(value: DecimalSource, format: NumberFormat = current, fine = false): string {
  const d = value instanceof Decimal ? value : new Decimal(value)
  if (d.isNan()) return '—'
  const neg = d.sign < 0
  const a = d.abs()
  let out: string
  if (!a.isFinite()) out = '∞'
  else if (format !== 'scientific' && (a.gte(1000) || a.gt(0) && a.lt(.01))) {
    out = a.gte(.000001) && a.lt(.01) ? trimFixed(a.toNumber(), 7) : grouped(a, format)
  } else if (a.gte('1e1000000')) {
    // Beyond a million digits the mantissa carries no information: show the exponent itself.
    out = `e${fmt(a.log10(), format)}`
  } else if (a.lt(1000)) {
    out = plain(a.toNumber(), fine ? 2 : a.lt(100) ? 1 : 0)
    if (!fine && a.lt(10) && !a.eq(a.floor())) out = trimFixed(a.toNumber(), 1)
  } else {
    const e = a.log10().floor()
    const m = a.div(Decimal.pow(10, e)).toNumber()
    out = `${trimFixed(m, 2)}e${e.toNumber()}`
  }
  return neg ? `−${out}` : out
}

/** Multiplier text for a levelled upgrade: `×base^L`, exact at any level. */
export function mulText(base: number, L: number, format: NumberFormat = current): string {
  return fmtMul(Decimal.pow(base, L), format)
}

/** Format a per-second rate. */
export function fmtRate(value: DecimalSource, format: NumberFormat = current): string {
  return fmt(value, format, true)
}

/** Geometric quality P uses the same precision in the studio, trials and saved works. */
export function fmtQuality(value: DecimalSource, format: NumberFormat = current): string {
  const d = value instanceof Decimal ? value : new Decimal(value)
  const p = d.toNumber()
  if (!Number.isFinite(p) || d.sign !== 0 && Math.abs(p) < .001) return fmt(d, format, true)
  return p < 10 ? p.toFixed(3) : p < 1000 ? p.toFixed(1) : fmt(p, format, true)
}

/** Load and its capacity have the same precision in full panels and compact previews. */
export function fmtLoad(load: number, capacity: number): string {
  return `${load.toFixed(2)} / ${capacity.toFixed(2)}`
}

/** Format a multiplier such as ×1.4. */
export function fmtMul(v: DecimalSource, format: NumberFormat = current): string {
  const d = v instanceof Decimal ? v : new Decimal(v)
  if (d.gte(1e4)) return `×${fmt(d, format)}`
  const x = d.toNumber()
  if (!Number.isFinite(x)) return '×∞'
  if (x >= 100) return `×${Math.round(x)}`
  if (x >= 10) return `×${trimFixed(x, 1)}`
  return `×${trimFixed(x, 2)}`
}

export function fmtPct(x: number, digits = 2): string {
  if (Math.abs(x) >= 1e19) return `${fmt(D(x).mul(100))}%`
  return `${trimFixed(x * 100, digits)}%`
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分 ${sec} 秒`
  return `${sec} 秒`
}

/**
 * Re-format long plain numbers inside a display string (e.g. upgrade effect
 * texts built by content) with the player's number format: any number whose
 * magnitude reaches 1e4, written as digits or in JS exponent form, is replaced.
 */
export function tidyNums(text: string, format: NumberFormat = current): string {
  return text.replace(/\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi, m => {
    const v = Number(m)
    if (!Number.isFinite(v) || format !== 'scientific' && /e/i.test(m)) return fmt(m, format, true)
    return Math.abs(v) >= 1e4 ? fmt(v, format) : m.replace(/e\+/i, 'e')
  })
}
