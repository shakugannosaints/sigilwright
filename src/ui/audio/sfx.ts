/**
 * Synthesized UI sound: soft glass/bell timbres through a small generated reverb.
 * Geometry voicing maps primitive tones onto a D major pentatonic scale.
 */
let ctx: AudioContext | undefined
let master: GainNode | undefined
let wet: GainNode | undefined
let volume = 0.7

const SCALE = [0, 2, 4, 7, 9]
const BASE = 293.66 // D4

export const noteHz = (degree: number, octave = 0) => {
  const o = Math.floor(degree / SCALE.length)
  const s = SCALE[((degree % SCALE.length) + SCALE.length) % SCALE.length]
  return BASE * 2 ** (octave + o + s / 12)
}

function impulse(ac: AudioContext, seconds = 2.4): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds)
  const buf = ac.createBuffer(2, len, ac.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2
  }
  return buf
}

export function audioContext(): AudioContext | undefined {
  if (typeof window === 'undefined') return undefined
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return undefined
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = volume
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.ratio.value = 3
    master.connect(comp).connect(ctx.destination)
    const verb = ctx.createConvolver()
    verb.buffer = impulse(ctx)
    wet = ctx.createGain()
    wet.gain.value = 0.32
    wet.connect(verb).connect(master)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export function setSfxVolume(v: number): void {
  volume = v
  if (master) master.gain.value = v
}

interface Voice { hz: number; t?: number; dur?: number; gain?: number; type?: OscillatorType; fm?: number; wet?: number }

function voice(v: Voice): void {
  const ac = audioContext()
  if (!ac || !master || !wet || volume <= 0) return
  const t0 = ac.currentTime + (v.t ?? 0)
  const dur = v.dur ?? 0.6
  const g = ac.createGain()
  const peak = (v.gain ?? 0.12)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  const osc = ac.createOscillator()
  osc.type = v.type ?? 'sine'
  osc.frequency.setValueAtTime(v.hz, t0)
  if (v.fm) {
    const mod = ac.createOscillator()
    const mg = ac.createGain()
    mod.frequency.value = v.hz * 2.0
    mg.gain.setValueAtTime(v.hz * v.fm, t0)
    mg.gain.exponentialRampToValueAtTime(1, t0 + dur * 0.7)
    mod.connect(mg).connect(osc.frequency)
    mod.start(t0)
    mod.stop(t0 + dur + 0.05)
  }
  osc.connect(g)
  g.connect(master)
  const send = ac.createGain()
  send.gain.value = v.wet ?? 1
  g.connect(send).connect(wet)
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}

export type SfxName = 'snap' | 'step' | 'tap' | 'select' | 'place' | 'delete' | 'save' | 'buy' | 'research' | 'discover' | 'star' | 'reforge' | 'connect' | 'soft' | 'toggle' | 'open'

export function sfx(name: SfxName, opt: { tone?: number } = {}): void {
  switch (name) {
    case 'tap': voice({ hz: 1318, dur: 0.07, gain: 0.025, wet: 0.2 }); break
    case 'toggle': voice({ hz: 988, dur: 0.09, gain: 0.03, wet: 0.3 }); break
    case 'select': voice({ hz: noteHz(7), dur: 0.18, gain: 0.035, fm: 0.4, wet: 0.5 }); break
    case 'open': voice({ hz: noteHz(5), dur: 0.35, gain: 0.04, fm: 0.3 }); voice({ hz: noteHz(7), t: 0.05, dur: 0.4, gain: 0.03, fm: 0.3 }); break
    case 'place': {
      const d = opt.tone ?? 0
      voice({ hz: noteHz(d), dur: 1.1, gain: 0.08, fm: 1.1 })
      voice({ hz: noteHz(d, 1), dur: 0.8, gain: 0.025, fm: 0.2 })
      break
    }
    case 'delete': voice({ hz: noteHz(-3), dur: 0.35, gain: 0.05, fm: 0.2, wet: 0.4 }); break
    case 'connect': voice({ hz: noteHz(9), dur: 0.25, gain: 0.04, fm: 0.6 }); break
    case 'soft': voice({ hz: noteHz(2), dur: 0.3, gain: 0.03 }); break
    case 'snap': voice({ hz: 2093, dur: 0.035, gain: 0.012, wet: 0.1 }); break
    case 'step': voice({ hz: noteHz(9), dur: 0.6, gain: 0.03, fm: 0.4, wet: 0.5 }); voice({ hz: noteHz(12), t: 0.08, dur: 0.8, gain: 0.025, fm: 0.3, wet: 0.5 }); break
    case 'buy': voice({ hz: noteHz(10), dur: 0.5, gain: 0.05, fm: 0.8 }); voice({ hz: noteHz(12), t: 0.06, dur: 0.6, gain: 0.035, fm: 0.5 }); break
    case 'save': [0, 2, 4].forEach((d, i) => voice({ hz: noteHz(d + 5), t: i * 0.07, dur: 1.2, gain: 0.05, fm: 0.7 })); break
    case 'research': [0, 2, 4, 5].forEach((d, i) => voice({ hz: noteHz(d + 5), t: i * 0.09, dur: 1.4, gain: 0.05, fm: 0.9 })); break
    case 'discover': [0, 1, 2, 3, 4, 5, 7].forEach((d, i) => voice({ hz: noteHz(d + 7), t: i * 0.06, dur: 1.6, gain: 0.035, fm: 1.4 })); break
    case 'star': [0, 4, 7, 9].forEach((d, i) => voice({ hz: noteHz(d + 10), t: i * 0.05, dur: 2.2, gain: 0.03, fm: 1.8 })); break
    case 'reforge':
      voice({ hz: noteHz(-5), dur: 3.2, gain: 0.1, fm: 0.4 })
      ;[0, 2, 4, 7].forEach((d, i) => voice({ hz: noteHz(d), t: 0.4 + i * 0.12, dur: 2.8, gain: 0.05, fm: 1 }))
      break
  }
}

/** Geometry resonance: a chord whose width follows the design's symmetry order. */
export function resonate(n: number): void {
  const count = Math.min(6, Math.max(1, n))
  for (let i = 0; i < count; i++) voice({ hz: noteHz(i * 2), t: i * 0.045, dur: 1.4, gain: 0.03, fm: 0.9 })
}

/** Star chart's C-major keyboard, through the existing sound-effects volume. */
export function playStarNote(hz: number): void {
  if (!Number.isFinite(hz)) return
  voice({ hz, dur: 1.1, gain: .075, fm: .6, wet: .6 })
  voice({ hz: hz * 2, dur: .65, gain: .012, wet: .35 })
}

export interface CinematicTone { from:number;to:number;duration:number;gain:number;delay?:number }
export const DIMENSION_SOUND_CUES:Readonly<Record<string,readonly CinematicTone[]>>={
  charge:[{from:55,to:165,duration:1.18,gain:.09},{from:293.66,to:440,duration:1.1,gain:.025}],
  cross:[{from:165,to:34,duration:.7,gain:.15},{from:1174.64,to:293.66,duration:.7,gain:.045}],
  reveal:[0,2,4].map((n,i)=>({from:noteHz(n,-1),to:noteHz(n),duration:1.9,gain:.025,delay:i*.08})),
  land:[0,2,4].map((n,i)=>({from:noteHz(n),to:noteHz(n),duration:.85,gain:.033,delay:i*.07})),
}
/** Cancellable ritual tones, all routed through the player's effects volume. */
function cinematicSound(cue:(stage:string,tone:(from:number,to:number,duration:number,gain:number,delay?:number)=>void)=>void) {
  const ac = volume > 0 ? audioContext() : undefined
  const bus = ac?.createGain(), sources = new Set<AudioScheduledSourceNode>()
  if (bus && master) bus.connect(master)
  const tone = (from: number, to: number, duration: number, gain: number, delay = 0) => {
    if (!ac || !bus) return
    const at = ac.currentTime + delay, osc = ac.createOscillator(), envelope = ac.createGain()
    osc.frequency.setValueAtTime(from, at); osc.frequency.exponentialRampToValueAtTime(to, at + duration)
    envelope.gain.setValueAtTime(.0001, at)
    envelope.gain.exponentialRampToValueAtTime(gain, at + .06)
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration)
    osc.connect(envelope).connect(bus); sources.add(osc)
    osc.onended = () => { sources.delete(osc); osc.disconnect(); envelope.disconnect() }
    osc.start(at); osc.stop(at + duration + .05)
  }
  return {
    cue(stage:string) { cue(stage,tone) },
    mute(hidden: boolean) { if (bus && ac) bus.gain.setTargetAtTime(hidden ? 0 : 1, ac.currentTime, .04) },
    stop() {
      for (const source of sources) { source.onended = null; try { source.stop() } catch { /* already ended */ }; source.disconnect() }
      sources.clear(); bus?.disconnect()
    },
  }
}
export const dimensionSound=()=>cinematicSound((stage,tone)=>{
  for(const n of DIMENSION_SOUND_CUES[stage]??[])tone(n.from,n.to,n.duration,n.gain,n.delay)
})
export function infinitySound() {
  return cinematicSound((stage,tone)=>{
      if (stage === 'rise') {
        tone(55, 220, 3, .08)
        for (let i = 0; i < 6; i++) tone(220 * 2 ** (i / 6), 440 * 2 ** (i / 6), .35, .025, i * .43)
      } else if (stage === 'break') {
        tone(110, 25, .7, .16); tone(1760, 180, .45, .055)
      } else if (stage === 'gather') {
        for (let i = 0; i < 4; i++) tone(noteHz(i * 2, -1), noteHz(i * 2), 3.6, .025, i * .15)
      } else {
        for (let i = 0; i < 4; i++) tone(noteHz(i * 2), noteHz(i * 2), 1.5, .035, i * .1)
      }
  })
}
