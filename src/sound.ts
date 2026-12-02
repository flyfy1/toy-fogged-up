// Fogged Up's sound (spec section 6), synthesised with the shared AudioEngine. A finger on wet glass: band-passed noise
// whose gain follows the finger's speed, with a squeak when it is fast; it stops the instant the finger does. The bus:
// a low rumble, always on after the first touch, lower while it stands. Doors, a knock, a drop reaching the gasket.
import { audio } from './engine/AudioEngine'
import { haptic } from './engine/juice'

/** silent while hidden, and in the scripted stills */
const STILL = new URLSearchParams(location.search).has('shot')
const quiet = () => STILL || document.hidden

function loopNoise(type: BiquadFilterType, freq: number, q: number) {
  const ctx = audio.ctx!
  const len = ctx.sampleRate * 2
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const g = ctx.createGain()
  g.gain.value = 0
  src.connect(f).connect(g).connect(ctx.destination)
  src.start()
  return g
}

let wipe: { g: GainNode; sq: GainNode; osc: OscillatorNode } | null = null
let bus: GainNode | null = null

function wipeVoice() {
  const ctx = audio.ctx
  if (!ctx) return null
  if (wipe) return wipe
  const g = loopNoise('bandpass', 700, 1.1)
  // the squeak: a sine at 1.1 to 1.6 kHz with a 30 Hz wobble
  const osc = ctx.createOscillator()
  osc.frequency.value = 1300
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 30
  const depth = ctx.createGain()
  depth.gain.value = 60
  lfo.connect(depth).connect(osc.frequency)
  const sq = ctx.createGain()
  sq.gain.value = 0
  osc.connect(sq).connect(ctx.destination)
  osc.start()
  lfo.start()
  wipe = { g, sq, osc }
  return wipe
}

export const sound = {
  unlock() {
    audio.unlock()
  },
  prewarm() {
    if (STILL) return
    audio.prewarm()
  },
  /** the finger moving on the glass at `speed` px/s */
  wipe(speed: number) {
    if (quiet()) return sound.stop()
    const v = wipeVoice()
    if (!v || !audio.ctx) return
    const t = audio.ctx.currentTime
    v.g.gain.setTargetAtTime(Math.min(0.09, speed / 7000), t, 0.02)
    const squeak = speed > 500 ? 0.02 : 0
    v.osc.frequency.setTargetAtTime(1100 + Math.min(500, (speed - 500) * 0.5), t, 0.05)
    v.sq.gain.setTargetAtTime(squeak, t, 0.03)
  },
  /** the finger stopped or lifted: silence at once */
  stop() {
    if (!wipe || !audio.ctx) return
    const t = audio.ctx.currentTime
    wipe.g.gain.cancelScheduledValues(t)
    wipe.g.gain.setTargetAtTime(0, t, 0.008)
    wipe.sq.gain.cancelScheduledValues(t)
    wipe.sq.gain.setTargetAtTime(0, t, 0.008)
  },
  /** the bus: on after the first touch; quieter while standing */
  bus(moving: boolean) {
    if (STILL || !audio.ctx) return
    if (!bus) bus = loopNoise('lowpass', 120, 0.7)
    const target = document.hidden ? 0 : moving ? 0.012 : 0.005
    bus.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.6)
  },
  /** the doors open or close: a hiss swept down */
  doors() {
    if (quiet()) return
    audio.noise({ dur: 0.5, gain: 0.03, filter: 'bandpass', freq: 3000, freqEnd: 800, q: 0.9, attack: 0.02 })
  },
  /** a knuckle on the glass */
  knock() {
    if (quiet()) return
    audio.tone({ freq: 180, type: 'sine', dur: 0.06, gain: 0.18, attack: 0.002 })
    audio.noise({ dur: 0.01, gain: 0.06, filter: 'bandpass', freq: 1800, q: 1, attack: 0.001 })
    haptic(8)
  },
  /** a drop reaches the gasket */
  sill() {
    if (quiet()) return
    audio.tone({ freq: 900, type: 'sine', dur: 0.02, gain: 0.02, attack: 0.002 })
  },
}
