/** Two looping tracks, cross-faded by view. Starts on the first user gesture. */
const TRACKS = { workshop: './audio/workshop_night.mp3', stars: './audio/star_chart.mp3' } as const
export type Track = keyof typeof TRACKS

const els: Partial<Record<Track, HTMLAudioElement>> = {}
let current: Track | undefined
let volume = 0.55
let started = false
let fadeId: number | undefined

function el(track: Track): HTMLAudioElement {
  let a = els[track]
  if (!a) {
    a = new Audio(TRACKS[track])
    a.loop = true
    a.preload = 'none'
    a.volume = 0
    els[track] = a
  }
  return a
}

function fadeTo(target: Track | undefined) {
  window.clearInterval(fadeId)
  const step = 0.04
  fadeId = window.setInterval(() => {
    let done = true
    for (const k of Object.keys(TRACKS) as Track[]) {
      const a = els[k]
      if (!a) continue
      const goal = k === target ? volume : 0
      const v = a.volume + Math.sign(goal - a.volume) * step
      a.volume = Math.abs(goal - a.volume) <= step ? goal : Math.min(1, Math.max(0, v))
      if (a.volume !== goal) done = false
      if (a.volume === 0 && k !== target && !a.paused) a.pause()
    }
    if (done) window.clearInterval(fadeId)
  }, 60)
}

export function playTrack(track: Track): void {
  if (!started) { current = track; return }
  if (current === track && !el(track).paused) return
  current = track
  const a = el(track)
  if (a.paused) void a.play().catch(() => undefined)
  fadeTo(track)
}

/** Call from a user gesture. */
export function startMusic(): void {
  if (started) return
  started = true
  playTrack(current ?? 'workshop')
}

export function setMusicVolume(v: number): void {
  volume = v
  if (!started) return
  if (current) {
    const a = el(current)
    if (v > 0 && a.paused) void a.play().catch(() => undefined)
    a.volume = v
  }
}
