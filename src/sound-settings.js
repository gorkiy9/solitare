// What the sound window edits. DEFAULTS is what every player hears.
export const DEFAULTS = {
  master: 1,
  // neutral: the recordings play as they are
  lift: { volume: 1, tone: 16000, body: 0, pitch: 1, attack: 0, length: 1, spread: 0 },
  slide: { volume: 1, tone: 16000, body: 0, pitch: 1, attack: 0, length: 1, spread: 0 },
}
export const KINDS = ['lift', 'slide']

// [min, max, step]
export const RANGES = {
  master: [0, 1, 0.01],
  volume: [0, 8, 0.05],
  tone: [150, 16000, 1],
  body: [-12, 12, 0.5],
  pitch: [0.5, 2, 0.01],
  attack: [0, 80, 1],
  length: [0.2, 1, 0.01],
  spread: [0, 1, 0.01],
}
// a new key: settings saved for the old processed sounds must not colour these
const KEY = 'solitaire-sound-original'

/** Anything missing, broken or out of range falls back to the default. */
export function sanitize(raw) {
  const number = (v, key, fallback) => {
    const [min, max] = RANGES[key]
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
  }
  const clean = { master: number(raw?.master, 'master', DEFAULTS.master) }
  for (const kind of KINDS)
    clean[kind] = Object.fromEntries(
      Object.entries(DEFAULTS[kind]).map(([key, value]) => [key, number(raw?.[kind]?.[key], key, value)]),
    )
  return clean
}

function load() {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY)))
  } catch {
    return sanitize(null)
  }
}
export const settings = load()

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // private mode: the settings live until the page closes
  }
}
