import { useEffect, useState } from 'react'
import { t, useLocale } from '../../i18n'
import { useUI } from '../store'

/** Radius of ring `i` (0 = innermost) in the rite's 400×400 viewBox. */
const ringR = (i: number) => 46 + i * 24

/**
 * Level-3 feedback for a ward promotion: the rings held so far stand still
 * and one new ring opens outward around them, with the ward's name below.
 * Purely decorative (pointer-events: none); skipped under reduced motion.
 */
export function WardRite() {
  useLocale()
  const reduce = useUI(s => s.settings.reduceMotion)
  const [tier, setTier] = useState<{ n: number; key: number } | null>(null)
  useEffect(() => {
    let tm = 0
    const on = (e: Event) => {
      const n = (e as CustomEvent<number>).detail
      setTier({ n, key: Date.now() })
      window.clearTimeout(tm)
      tm = window.setTimeout(() => setTier(null), 2600)
    }
    window.addEventListener('sw:ward', on)
    return () => { window.removeEventListener('sw:ward', on); window.clearTimeout(tm) }
  }, [])
  if (!tier || reduce) return null
  const held = Math.max(0, tier.n - 1)
  const from = held ? ringR(held - 1) : 0
  const to = ringR(held)
  return (
    <div className="ward-rite" key={tier.key} aria-hidden>
      <svg viewBox="-200 -200 400 400" width={400} height={400}>
        {Array.from({ length: held }, (_, i) => (
          <circle key={i} r={ringR(i)} className="wr-held" />
        ))}
        <circle r={to} className="wr-new" style={{ ['--wr-from' as string]: `${from / to}` }} />
      </svg>
      <div className="wr-name serif">{t(`ward.${tier.n}`)}</div>
    </div>
  )
}
