import { useEffect, useMemo, useRef, useState } from 'react'
import { playStarNote } from '../audio/sfx'
import { StarMelody, starFrequency } from './melody'

export function useStarMusic(sky: string, owner: object, reduced: boolean) {
  const matcher = useRef(new StarMelody())
  const noteTimer = useRef<number | undefined>(undefined), dustTimer = useRef<number | undefined>(undefined)
  const serial = useRef(0)
  const [playing, setPlaying] = useState<string>(), [burst, setBurst] = useState(0)
  const reset = () => matcher.current.reset()
  useEffect(() => {
    matcher.current.reset(); setPlaying(undefined); setBurst(0)
    return () => { matcher.current.reset(); clearTimeout(noteTimer.current); clearTimeout(dustTimer.current) }
  }, [sky, owner])
  const play = (id: string, degree: number) => {
    playStarNote(starFrequency(degree))
    setPlaying(id); clearTimeout(noteTimer.current)
    noteTimer.current = window.setTimeout(() => setPlaying(undefined), 650)
    if (matcher.current.feed(degree, performance.now())) {
      setBurst(++serial.current); clearTimeout(dustTimer.current)
      dustTimer.current = window.setTimeout(() => setBurst(0), reduced ? 4000 : 8000)
    }
  }
  return { play, reset, playing, burst }
}

export function StarDust({ burst, reduced }: { burst: number; reduced: boolean }) {
  const particles = useMemo(() => !burst ? [] : Array.from({ length: 72 }, () => ({
    x: 25 + Math.random() * 950, y: 25 + Math.random() * 550,
    scale: .55 + Math.random() * .85, delay: Math.random() * .4,
  })), [burst])
  if (!burst) return null
  return <g key={burst} className={`st-music-dust${reduced ? ' reduced' : ''}`} aria-hidden="true" data-star-burst={burst}>
    {particles.map((p, i) => <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.scale})`}>
      <path className="st-music-particle" style={{ animationDelay: `${p.delay}s` }} d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" />
    </g>)}
  </g>
}
