// The brass that greets a finished game. Played by oscillators, so there is nothing to download.

const C3 = 130.81, C4 = 261.63, E4 = 329.63, F4 = 349.23, G4 = 392, A4 = 440, B4 = 493.88, C5 = 523.25, D5 = 587.33, E5 = 659.26

// ta-ta-ta TAA, ta-ta TAAAA: [start, length, notes], in seconds
const SCORE = [
  [0, 0.11, [C4, E4, G4]],
  [0.15, 0.11, [C4, E4, G4]],
  [0.3, 0.11, [C4, E4, G4]],
  [0.45, 0.38, [E4, G4, C5]],
  [0.9, 0.11, [F4, A4, C5]],
  [1.05, 0.11, [G4, B4, D5]],
  [1.2, 1.5, [C3, C4, G4, C5, E5]],
]
/** The two accents, for whatever wants to burst together with them. */
export const ACCENTS = [0.45, 1.2]
const LEVEL = 0.05 // the card recordings are quiet, and this must not startle after them

function brass(ctx, to, at, length, pitch, share) {
  const end = at + length
  const loud = ctx.createGain()
  loud.gain.setValueAtTime(0, at)
  loud.gain.linearRampToValueAtTime(share, at + 0.025)
  loud.gain.setTargetAtTime(share * 0.7, at + 0.025, 0.12)
  loud.gain.setTargetAtTime(0, end, 0.06)
  // a horn opens up as it is blown: the overtones come after the note
  const bright = ctx.createBiquadFilter()
  bright.type = 'lowpass'
  bright.Q.value = 0.8
  bright.frequency.setValueAtTime(pitch * 1.5, at)
  bright.frequency.linearRampToValueAtTime(Math.min(6000, pitch * 7), at + 0.05)
  bright.frequency.setTargetAtTime(Math.min(4000, pitch * 4), at + 0.05, 0.2)
  bright.connect(loud).connect(to)
  for (const detune of [-5, 6]) {
    const reed = ctx.createOscillator()
    reed.type = 'sawtooth'
    reed.frequency.value = pitch
    reed.detune.setValueAtTime(detune - 35, at) // the lip slides up into the note
    reed.detune.linearRampToValueAtTime(detune, at + 0.04)
    reed.connect(bright)
    reed.start(at)
    reed.stop(end + 0.5)
  }
}

function drum(ctx, to, at) {
  const skin = ctx.createOscillator()
  const loud = ctx.createGain()
  skin.frequency.setValueAtTime(130, at)
  skin.frequency.exponentialRampToValueAtTime(65.4, at + 0.09)
  loud.gain.setValueAtTime(0, at)
  loud.gain.linearRampToValueAtTime(1.4, at + 0.004)
  loud.gain.setTargetAtTime(0, at + 0.004, 0.16)
  skin.connect(loud).connect(to)
  skin.start(at)
  skin.stop(at + 1.2)
}

/** A small hall. */
function hall(ctx) {
  const length = Math.round(ctx.sampleRate * 1.3)
  const echo = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let side = 0; side < 2; side++) {
    const data = echo.getChannelData(side)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3
  }
  const room = ctx.createConvolver()
  room.buffer = echo
  return room
}

/** Starts at once; returns a way to fade it out early. */
export function fanfare(ctx, to) {
  const start = ctx.currentTime + 0.02
  const band = ctx.createGain()
  const out = ctx.createGain()
  const wet = ctx.createGain()
  band.gain.value = LEVEL
  wet.gain.value = 1
  band.connect(out)
  band.connect(hall(ctx)).connect(wet).connect(out)
  out.connect(to)
  for (const [at, length, notes] of SCORE) for (const pitch of notes) brass(ctx, band, start + at, length, pitch, 1.7 / Math.sqrt(notes.length))
  for (const at of ACCENTS) drum(ctx, band, start + at)
  return () => out.gain.setTargetAtTime(0, ctx.currentTime, 0.08)
}
