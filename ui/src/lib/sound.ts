// Every sound is made here, from a small physical model of wood: a short knock that sets a
// few resonances ringing. No samples, so it is instant, tiny and never sounds looped.
let context: AudioContext | null = null
let output: GainNode | null = null
let volume = 0.7

/** Room for sounds that overlap; the curve below brings the level back. */
const HEADROOM = 0.5
// Rounds off peaks instead of letting them crackle. A compressor would remember what came
// before: its first sounds after launch come out muffled.
const SOFT = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) / HEADROOM))

export function setVolume(value: number) {
  volume = value
  if (output) output.gain.value = value * HEADROOM
}

function studio(): [AudioContext, GainNode] {
  if (!context || !output) {
    context = new AudioContext({ latencyHint: 'interactive' })
    output = context.createGain()
    output.gain.value = volume * HEADROOM
    const soften = context.createWaveShaper()
    soften.curve = SOFT
    output.connect(soften).connect(context.destination)
  }
  if (context.state === 'suspended') void context.resume()
  return [context, output]
}

/** A piece meeting the board. `body` is the main resonance in Hz; heavier pieces sit lower. */
function knock(body: number, strength = 1, delay = 0) {
  const [audio, out] = studio()
  const start = audio.currentTime + delay
  const drift = 0.97 + Math.random() * 0.06 // no two placements are identical
  const noise = audio.createBufferSource()
  const length = Math.floor(audio.sampleRate * 0.012)
  const buffer = audio.createBuffer(1, length, audio.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3
  noise.buffer = buffer
  const contact = audio.createBiquadFilter()
  contact.type = 'lowpass'
  contact.frequency.value = 3800
  const contactGain = audio.createGain()
  contactGain.gain.value = 0.35 * strength
  noise.connect(contact).connect(contactGain).connect(out)
  noise.start(start)
  // Ratios of a short wooden block, the upper ones dying first.
  for (const [ratio, level, decay] of [[1, 0.5, 0.09], [2.57, 0.22, 0.05], [4.95, 0.1, 0.028]] as const) {
    const ring = audio.createOscillator()
    ring.frequency.setValueAtTime(body * ratio * drift * 1.06, start)
    ring.frequency.exponentialRampToValueAtTime(body * ratio * drift, start + 0.02)
    const envelope = audio.createGain()
    envelope.gain.setValueAtTime(level * strength, start)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + decay)
    ring.connect(envelope).connect(out)
    ring.start(start)
    ring.stop(start + decay + 0.02)
  }
}

/** A soft struck bar, for moments that deserve a note. */
function chime(frequency: number, delay = 0, level = 0.16, length = 0.9) {
  const [audio, out] = studio()
  const start = audio.currentTime + delay
  for (const [ratio, share] of [[1, 1], [2.76, 0.22], [5.4, 0.07]] as const) {
    const ring = audio.createOscillator()
    ring.frequency.value = frequency * ratio
    const envelope = audio.createGain()
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(level * share, start + 0.006)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length / ratio)
    ring.connect(envelope).connect(out)
    ring.start(start)
    ring.stop(start + length)
  }
}

export const sounds = {
  move: () => knock(310, 0.8),
  capture: () => { knock(420, 0.9); knock(250, 0.8, 0.035) },
  castle: () => { knock(300, 0.8); knock(330, 0.75, 0.11) },
  check: () => { knock(330, 0.95); chime(587, 0.02, 0.08, 0.35) },
  promote: () => { knock(300, 0.8); chime(523, 0.05, 0.12); chime(784, 0.14, 0.12) },
  illegal: () => knock(130, 0.5),
  /** Someone at the table says a word: a fingertip on wood, twice. */
  say: () => { knock(560, 0.14); knock(640, 0.1, 0.07) },
  doubt: () => { chime(392, 0, 0.1, 0.5); chime(370, 0.12, 0.1, 0.6) },
  start: () => { knock(290, 0.7); knock(290, 0.7, 0.13) },
  win: () => [523, 659, 784].forEach((f, i) => chime(f, i * 0.11)),
  loss: () => [440, 349].forEach((f, i) => chime(f, i * 0.16, 0.13)),
  draw: () => [440, 440].forEach((f, i) => chime(f, i * 0.16, 0.12)),
  brilliant: () => [784, 988, 1319].forEach((f, i) => chime(f, i * 0.07, 0.12, 1.1)),
  right: () => { chime(659, 0, 0.12, 0.5); chime(880, 0.08, 0.12, 0.6) },
  wrong: () => chime(196, 0, 0.16, 0.4),
  lowTime: () => { knock(900, 0.5); knock(900, 0.5, 0.12) },
  done: () => { chime(587, 0, 0.12); chime(880, 0.1, 0.12) },
}

export function soundForMove(move: { capture: boolean; check: boolean; castle: boolean; promotion: string | null }) {
  if (move.check) sounds.check()
  else if (move.promotion) sounds.promote()
  else if (move.castle) sounds.castle()
  else if (move.capture) sounds.capture()
  else sounds.move()
}
