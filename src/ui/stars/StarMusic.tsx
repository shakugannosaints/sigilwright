import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { playStarNote } from '../audio/sfx'
import { StarMelody, starFrequency } from './melody'

export function useStarMusic(sky: string, owner: object, reduced: boolean, onMelody: () => void) {
  const matcher = useRef(new StarMelody())
  const noteTimer = useRef<number | undefined>(undefined), dustTimer = useRef<number | undefined>(undefined)
  const serial = useRef(0)
  const [playing, setPlaying] = useState<string>(), [burst, setBurst] = useState(0)
  const reset = () => matcher.current.reset()
  useEffect(() => {
    matcher.current.reset(); setPlaying(undefined); setBurst(0)
    return () => { matcher.current.reset(); clearTimeout(noteTimer.current); clearTimeout(dustTimer.current) }
  }, [sky, owner])
  const play = (id: string, degree: number,octave=0) => {
    playStarNote(starFrequency(degree,octave))
    setPlaying(id); clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setPlaying(undefined), 650)
    if (matcher.current.feed(degree, performance.now())) {
      onMelody()
      setBurst(++serial.current); clearTimeout(dustTimer.current)
      dustTimer.current = window.setTimeout(() => setBurst(0), reduced ? 4000 : 8000)
    }
  }
  return { play, reset, playing, burst }
}

export function StarDust({ burst, reduced,field=false }: { burst: number; reduced: boolean;field?:boolean }) {
  const ink = `st-music-${useId().replaceAll(':', '')}`
  const particles = useMemo(() => !burst ? [] : Array.from({ length: 72 }, () => ({
    x: (field?-350:45) + Math.random() * (field?1700:910), y: (field?-200:45) + Math.random() * (field?1100:510),
    scale: .65 + Math.random() * .95, delay: Math.random() * 2.6,
    dx: Math.random() * 50 - 25, dy: -25 - Math.random() * 55,
    turn: Math.random() * 60 - 30, duration: 3.8 + Math.random() * 1.5,
  })), [burst,field])
  const meteors = useMemo(() => !burst ? [] : Array.from({ length: 6 }, (_, i) => ({
    x: (field?-250:70) + Math.random() * (field?1300:600), y: (field?-180:60) + Math.random() * (field?800:280),
    delay: .35 + i * .72, duration: 1.7 + Math.random() * .7,
  })), [burst,field])
  if (!burst) return null
  return <g key={burst} className={`st-music-dust${reduced ? ' reduced' : ''}`} aria-hidden="true" data-star-burst={burst} clipPath={`url(#${ink}-bounds)`}>
    <defs>
      <clipPath id={`${ink}-bounds`}><rect x={field?-420:12} y={field?-280:12} width={field?1840:976} height={field?1240:576} /></clipPath>
      <radialGradient id={`${ink}-glow`}>
        <stop stopColor="var(--gold)" stopOpacity=".7" />
        <stop offset=".45" stopColor="var(--gold)" stopOpacity=".2" />
        <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${ink}-tail`} gradientUnits="userSpaceOnUse" x1="-96" y1="-44" x2="0" y2="0">
        <stop stopColor="var(--gold)" stopOpacity="0" />
        <stop offset=".6" stopColor="var(--gold)" stopOpacity=".45" />
        <stop offset="1" stopColor="var(--stardust)" />
      </linearGradient>
    </defs>
    <g transform="translate(500 300)">
      <ellipse className="st-music-aura" rx="350" ry="215" fill={`url(#${ink}-glow)`} />
      {[0, .65, 1.3].map(delay => <circle key={delay} className="st-music-ripple" r="110" style={{ animationDelay: `${delay}s` }} />)}
    </g>
    <g className="st-music-sparks">
      {particles.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.scale})`}>
        <path className={`st-music-particle${i % 9 === 0 ? ' pale' : ''}`} style={{
          '--music-x': `${p.dx}px`, '--music-y': `${p.dy}px`, '--music-turn': `${p.turn}deg`,
          animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`,
        } as CSSProperties} d="M0 -5L1 -1L5 0L1 1L0 5L-1 1L-5 0L-1 -1Z" />
      </g>)}
    </g>
    <g className="st-music-meteors">
      {meteors.map((m, i) => <g key={i} transform={`translate(${m.x} ${m.y})`}>
        <g className="st-music-meteor" style={{ animationDelay: `${m.delay}s`, animationDuration: `${m.duration}s` }}>
          <path d="M-96 -44Q-40 -23 0 0" stroke={`url(#${ink}-tail)`} fill="none" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" fill="var(--stardust)" />
        </g>
      </g>)}
    </g>
  </g>
}
