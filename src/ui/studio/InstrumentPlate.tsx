import { memo, useId } from 'react'
import type { ShapeDef } from '../../core/sigil/types'
import { R } from '../../core/registry'
import { t, useLocale } from '../../i18n'
import type { Skin } from '../skin'

/* Unit space belongs to StudioCanvas. The ward has radius 1 at every zoom. */
function ticks(count: number, inner: number, outer: number) {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * Math.PI * 2 / count, x = Math.cos(angle), y = Math.sin(angle)
    return `M${(x * inner).toFixed(4)} ${(y * inner).toFixed(4)}L${(x * outer).toFixed(4)} ${(y * outer).toFixed(4)}`
  }).join('')
}

export const InstrumentPlate = memo(function InstrumentPlate({ skin, engraving }: { skin: Skin; engraving?: { rose: string; openings: string } }) {
  const hatch = useId()
  // Keep the rim inside the outer inscription band and open at each cardinal tick.
  if (skin === 'default') return <g data-instrument={skin} aria-hidden="true" pointerEvents="none">
    <defs>
      <radialGradient id={hatch} cx=".46" cy=".58" r=".63">
        <stop stopColor="#1c2644" stopOpacity=".32" />
        <stop offset=".78" stopColor="#203157" stopOpacity=".45" />
        <stop offset="1" stopColor="#0b1022" stopOpacity=".58" />
      </radialGradient>
    </defs>
    <circle r="1" fill={`url(#${hatch})`} />
    {/* Larger local units avoid accumulated dash-length error on unit circles. */}
    <g stroke="var(--desk-brass)" strokeLinecap="butt" transform="scale(.001)">
      <circle r="1014" pathLength="360" strokeDasharray="84 6" strokeDashoffset="-3" strokeWidth="2" opacity=".26" />
      <circle r="1048" pathLength="360" strokeDasharray="84 6" strokeDashoffset="-3" strokeWidth="2" opacity=".35" />
      <circle r="1059" pathLength="360" strokeDasharray="24 6" strokeDashoffset="-3" strokeWidth="4" opacity=".5" />
    </g>
  </g>
  if (skin === 'blueprint') return <g data-instrument={skin} aria-hidden="true" pointerEvents="none" fill="none" stroke="#97adbf" strokeWidth=".0022">
    <circle r="1.176" strokeDasharray=".014 .015" />
    <path d="M-1.245 0H1.245 M0 -1.225V1.225" strokeDasharray=".06 .018 .006 .018" />
    <g className="plate-measure">
      <path d="M.04 1H1.395 M.04 -1H1.395" strokeDasharray=".009 .019" />
      <path d="M1.35 -1V1 M1.32 -1h.065 M1.32 1h.065" />
      <path d="m1.35 -1 .01 .03h-.02z M1.35 1l.01 -.03h-.02z" fill="#97adbf" />
      <g transform="translate(1.35 0) rotate(90) scale(1 -1)" stroke="none">
        <rect x="-.14" y="-.032" width=".28" height=".064" fill="var(--skin-field)" />
        <text textAnchor="middle" dominantBaseline="central" fill="var(--skin-imprint)" fontSize=".045">Ø 2.00</text>
      </g>
    </g>
  </g>
  const brass = skin === 'brass'
  const rim = brass ? '#514632' : '#25232b', metal = brass ? '#b8a57b' : '#c8c3c8'
  return <g data-instrument={skin} aria-hidden="true" pointerEvents="none">
    <defs><pattern id={hatch} width=".012" height=".012" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
      <path d="M0 0V.012" stroke={rim} strokeWidth=".003" />
    </pattern></defs>
    <circle r="1.185" fill={rim} stroke={metal} strokeWidth=".004" />
    {brass ? <>
      <circle r="1.178" fill={metal} /><circle r="1.167" fill={`url(#${hatch})`} />
      <circle r="1.148" fill={metal} /><circle r="1.073" fill={rim} />
      <circle r="1.063" fill="#f6f0db" /><circle r="1.006" fill="none" stroke={rim} strokeWidth=".003" />
      <path d={ticks(120,1.154,1.171)} stroke={rim} strokeWidth=".002" />
      <path d={ticks(12,1.148,1.176)} stroke={rim} strokeWidth=".0045" />
    </> : <>
      <circle r="1.167" fill="none" stroke={metal} strokeWidth=".006" pathLength="360" strokeDasharray="26 4" />
      <circle r="1.066" fill="#dcd8d2" /><circle r="1.037" fill="none" stroke={rim} strokeWidth=".002" />
      <circle r="1.013" fill="none" stroke={rim} strokeWidth=".003" />
      <path d={ticks(72,1.042,1.06)} stroke={rim} strokeWidth=".0026" />
    </>}
    {engraving && <g>
      <defs>
        <pattern id={hatch + '-cut'} width=".018" height=".018" patternUnits="userSpaceOnUse" patternTransform={brass ? 'rotate(34)' : 'rotate(-58)'}>
          <path d="M0 0V.018" stroke={brass ? '#aa9670' : '#837c86'} strokeWidth={brass ? '.0028' : '.006'} />
        </pattern>
        <mask id={hatch + '-ward'} x="-1" y="-1" width="2" height="2" maskUnits="userSpaceOnUse">
          <circle r="1" fill="white" /><path d={engraving.openings} fill="black" />
        </mask>
      </defs>
      <path d={engraving.rose} fill={`url(#${hatch}-cut)`} mask={`url(#${hatch}-ward)`} />
    </g>}
  </g>
})

export const SheetLegend = memo(function SheetLegend({ id, shapes }: { id?: string; shapes: ShapeDef[] }) {
  useLocale()
  const parts = new Map<string, number>()
  for (const shape of shapes) parts.set(shape.prim, (parts.get(shape.prim) ?? 0) + 1)
  const number = id?.match(/^d(\d+)$/)?.[1]
  return <div className="sheet-legend">
    {id && <div className="sheet-index"><span>{t('studio.sheet.index')}</span><b>{number ? 'D.' + number.padStart(2, '0') : id}</b></div>}
    {parts.size > 0 && <div className="sheet-parts"><span>{t('studio.sheet.parts')}</span>
      {parts.size <= 5 ? <dl>{Array.from(parts, ([prim, n]) => {
        const def = R.primitives.get(prim)
        return <div key={prim}><dt>{def ? t(def.nameKey) : prim}</dt><dd>{n}</dd></div>
      })}</dl> : <b>{shapes.length}</b>}
    </div>}
  </div>
})
