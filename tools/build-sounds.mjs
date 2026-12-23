// Takes the two card recordings as they are: only the silence around the card is cut off
// the low hum of the room is filtered out and the level is set. No other processing.
// Needs ffmpeg. Usage: node tools/build-sounds.mjs <folder with recordings> <output folder>
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir } from 'node:fs/promises'

const run = promisify(execFile)
const [, , src, out] = process.argv

// recording, start, end, gain in dB (three times the amplitude of the sounds used at first)
const SOUNDS = {
  lift: ['поднятие_карты.m4a', 0.66, 0.92, 17.9],
  slide: ['опускание_карты.m4a', 0.33, 0.84, 11.8],
}

await mkdir(out, { recursive: true })
for (const [kind, [file, from, to, gain]] of Object.entries(SOUNDS)) {
  const filters = [
    'highpass=f=190', 'highpass=f=190', // the room hums below this; before the cut, so the filter has settled
    `atrim=${from}:${to}`, 'asetpts=PTS-STARTPTS', `volume=${gain}dB:precision=float`,
    'afade=t=in:d=0.005', `afade=t=out:st=${(to - from - 0.04).toFixed(3)}:d=0.04`, // no click at the cuts
  ].join(',')
  // the recordings are very quiet, 24 bits keep them free of rounding noise
  await run('ffmpeg', ['-y', '-v', 'error', '-i', `${src}/${file}`, '-af', filters, '-c:a', 'pcm_s24le', `${out}/${kind}-1.wav`])
}
