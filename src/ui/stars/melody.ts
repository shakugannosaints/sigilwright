export const STAR_NOTES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const
const SEMITONES = [0, 2, 4, 5, 7, 9, 11]
export const TWINKLE = [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] as const

/** Fixed chart coordinates, independent of ownership, ordering or the selected sky. */
export function starDegree(x: number): number {
  return Math.max(0, Math.min(6, Math.floor((x - 160) / 100)))
}
export function starFrequency(degree: number,octave=0): number {
  return 523.2511306011972 * 2 ** (SEMITONES[degree] / 12+octave)
}
/** Continue the same fixed left-to-right keyboard into the surrounding sky. */
export function starPitch(x:number){
  const step=Math.floor((x-160)/100),degree=((step%7)+7)%7,octave=Math.floor(step/7)
  return {degree,octave,hz:starFrequency(degree,octave),note:STAR_NOTES[degree]+(5+octave)}
}

/** Match the suffix so a mistaken opening never prevents starting the tune again. */
export class StarMelody {
  private notes: number[] = []
  private last?: number
  reset(): void { this.notes = []; this.last = undefined }
  feed(degree: number, now: number): boolean {
    if (this.last !== undefined && (now - this.last > 8000 || now < this.last)) this.reset()
    this.last = now
    this.notes.push(degree)
    if (this.notes.length > TWINKLE.length) this.notes.shift()
    if (this.notes.length !== TWINKLE.length || !TWINKLE.every((note, i) => note === this.notes[i])) return false
    this.reset()
    return true
  }
}
