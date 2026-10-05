import Decimal from 'break_eternity.js'

type Ratio = { n: bigint; d: bigint }

/** Read the finite decimal representation without another floating-point division. */
function ratio(value: Decimal): Ratio | null {
  const match = /^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(value.toString())
  if (!match) return null
  const fraction = match[2] ?? ''
  const scale = fraction.length - Number(match[3] ?? 0)
  // This path only resolves individually representable payouts. Huge values keep Decimal arithmetic.
  if (Math.abs(scale) > 128) return null
  const digits = BigInt(match[1] + fraction)
  return scale > 0 ? { n: digits, d: 10n ** BigInt(scale) } : { n: digits * 10n ** BigInt(-scale), d: 1n }
}

/** floor((amount / threshold)^power × factors), with one final rounding. */
export function powerGain(amount: Decimal, threshold: number, power: number, factors: readonly Decimal[]): Decimal {
  if (!amount.isFinite() || !amount.gte(threshold) || !(threshold > 0) || !Number.isFinite(power)) return new Decimal(0)
  if (factors.some(f => !f.isFinite() || !f.gt(0))) return new Decimal(0)
  let raw = amount.div(threshold).pow(power)
  for (const f of factors) raw = raw.mul(f)
  if (!raw.isFinite() || !raw.gt(0)) return new Decimal(0)
  // Layered values no longer retain individual integer units.
  if (![0.25, 0.5, 0.75].includes(power) || raw.layer !== 0) return raw.floor()

  const value = raw.toNumber()
  // Decimal.pow uses logarithms. Around an integer, its last few bits can fall on either side.
  // The tolerance only selects a verification path; it never adds to the payout.
  const nearInteger = Math.abs(value - Math.round(value)) <= 64 * Number.EPSILON * Math.max(1, value)
  if (!Number.isSafeInteger(Math.round(value)) || !nearInteger) return raw.floor()

  // Layer-one inputs no longer retain their exact decimal integer. Recognize
  // an exact inverse in Decimal's own representation (not an epsilon reward).
  // Adjacent representable values still take the ordinary comparison path.
  if (amount.layer > 0) {
    const candidate = new Decimal(Math.round(value))
    const inverse = factors.reduce((v, f) => v.div(f), candidate).pow(1 / power).mul(threshold)
    if (amount.eq(inverse)) return candidate
  }

  const inputs = [amount, new Decimal(threshold), ...factors].map(ratio)
  if (inputs.some(r => !r)) return raw.floor()
  const [crowns, cost, ...muls] = inputs as Ratio[]
  const mul = muls.reduce((a, b) => ({ n: a.n * b.n, d: a.d * b.d }), { n: 1n, d: 1n })
  // y = (C/T)^(3/4) M; k <= y iff k^4 (C.den T.num)^3 M.den^4 <= (C.num T.den)^3 M.num^4.
  const p = BigInt(power * 4)
  const numerator = (crowns.n * cost.d) ** p * mul.n ** 4n
  const denominator = (crowns.d * cost.n) ** p * mul.d ** 4n
  let lo = 0n, hi = 1n << 53n
  while (lo + 1n < hi) {
    const mid = (lo + hi) / 2n
    if (mid ** 4n * denominator <= numerator) lo = mid
    else hi = mid
  }
  return new Decimal(Number(lo))
}
