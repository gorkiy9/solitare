// The v2 card sounds, one per kind, used exactly as supplied: lift-1 is card-lift-matched,
// slide-1 is card-drop-quiet-rustle. (tools/build-sounds.mjs made the first version.)
// With more takes, one is picked at random, never the same twice in a row.

import { fanfare } from './fanfare.js'
import { KINDS, RANGES, settings } from './sound-settings.js'

const TAKES = 1
// how loud the cards are; after the compressor, so it cannot make up for it
const CARDS = 0.7
export const FILES = Object.fromEntries(
  KINDS.map((kind) => [kind, Array.from({ length: TAKES }, (_, i) => `${kind}-${i + 1}.wav`)]),
)

let ctx = null
let out = null
let master = null
let hush = null // stops the fanfare
const bank = {}
const lastAt = {}
const lastTake = {}

/** Fetch and decode ahead of time, so the very first click already sounds. */
export async function loadSounds(folder) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext
  if (!Offline) return
  const decoder = new Offline(1, 1, 48000)
  await Promise.all(Object.entries(FILES).map(async ([kind, files]) => {
    bank[kind] = await Promise.all(files.map(async (file) => {
      const response = await fetch(folder + file)
      if (!response.ok) throw new Error(`sound missing: ${file}`)
      return decoder.decodeAudioData(await response.arrayBuffer())
    }))
  }))
}

/** Browsers allow sound only after a click or tap. */
export function unlock() {
  if (!ctx) {
    const Ctx = window.AudioContext ?? window.webkitAudioContext
    if (!Ctx) return
    ctx = new Ctx({ latencyHint: 'interactive' })
    out = ctx.createDynamicsCompressor()
    out.threshold.value = -14
    out.ratio.value = 5
    master = ctx.createGain()
    const cards = ctx.createGain()
    cards.gain.value = CARDS
    out.connect(cards).connect(master).connect(ctx.destination)
  }
  master.gain.value = settings.master
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
}

/** A random take that differs from the previous one. */
export function pickTake(previous, count = TAKES, random = Math.random) {
  if (previous === undefined || count < 2) return Math.floor(random() * count)
  return (previous + 1 + Math.floor(random() * (count - 1))) % count
}

export function playFanfare() {
  if (!ctx || document.hidden) return
  stopFanfare()
  hush = fanfare(ctx, master)
}

export function stopFanfare() {
  hush?.()
  hush = null
}

export function play(kind, { gain = 1, pan = 0, take } = {}) {
  if (!ctx || !bank[kind] || document.hidden) return
  const now = ctx.currentTime
  // a deal or a gathered deck is a patter, not a wall of noise
  if (now - (lastAt[kind] ?? -1) < 0.034) return
  lastAt[kind] = now
  lastTake[kind] = take ?? pickTake(lastTake[kind])
  const set = settings[kind]
  const wobble = (amount) => 1 + (Math.random() * 2 - 1) * amount * set.spread
  const source = ctx.createBufferSource()
  source.buffer = bank[kind][lastTake[kind]]
  const rate = (source.playbackRate.value = set.pitch * wobble(0.12))
  const volume = ctx.createGain()
  const loud = gain * set.volume * wobble(0.35)
  const length = (source.buffer.duration / rate) * set.length
  const attack = Math.min(set.attack / 1000, length / 2)
  volume.gain.setValueAtTime(attack ? 0 : loud, now)
  if (attack) volume.gain.linearRampToValueAtTime(loud, now + attack)
  if (set.length < 1) {
    volume.gain.setValueAtTime(loud, Math.max(now + attack, now + length * 0.5))
    volume.gain.linearRampToValueAtTime(0, now + length)
  }
  const side = ctx.createStereoPanner()
  side.pan.value = Math.max(-0.6, Math.min(0.6, pan))
  // two gentle low-passes in a row take the ring off, then the body is shaped;
  // with the tone fully open the recording goes through untouched
  const soft = (set.tone < RANGES.tone[1] ? [0, 1] : []).map(() => {
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = set.tone
    f.Q.value = -3
    return f
  })
  const body = ctx.createBiquadFilter()
  body.type = 'peaking'
  body.frequency.value = 260
  body.Q.value = 0.9
  body.gain.value = set.body
  soft.reduce((from, f) => from.connect(f), source).connect(body).connect(volume).connect(side).connect(out)
  source.start(now)
  if (set.length < 1) source.stop(now + length)
}
