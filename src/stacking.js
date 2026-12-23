import { W, H, THICK } from './card.js'

// Paper can't pass through paper. Every frame the moving cards are compared with
// whatever they are over, and the upper one of each pair is raised until it clears.
const CLEAR = THICK + 0.001
const REACH = Math.hypot(W, H)
const NEAR_HOME = 0.6
const HIGHEST = 0.9 // a pile-up in the air may cross rather than fly at the camera

const above = new Map() // pair of cards -> does the first one lie over the second
let frame = 0

const still = (c) => !c.awake || (c.wait > 0 && c.mode === 'rest')
const steep = (c) => Math.abs(Math.cos(c.v.phi)) < 0.2

/** In one pile and nearly there, the pile decides; -1, 1, or 0 when it doesn't. */
function pileOrder(a, b) {
  if (a.spot.pile !== b.spot.pile || a.mode === 'held' || b.mode === 'held') return 0
  const near = (c) => Math.hypot(c.v.x - c.spot.x, c.v.z - c.spot.z) < NEAR_HOME
  return near(a) && near(b) ? a.spot.layer - b.spot.layer : 0
}

/** Lowest and highest a sits over b, before any raising. Null if they don't overlap. */
function gapBetween(a, b) {
  let lo = Infinity, hi = -Infinity
  const pa = a.samples(frame), pb = b.samples(frame)
  if (!steep(b))
    for (let i = 0; i < pa.length; i += 3) {
      const y = b.heightAt(pa[i], pa[i + 1])
      if (y === null) continue
      const d = pa[i + 2] - y
      if (d < lo) lo = d
      if (d > hi) hi = d
    }
  if (!steep(a))
    for (let i = 0; i < pb.length; i += 3) {
      const y = a.heightAt(pb[i], pb[i + 1])
      if (y === null) continue
      const d = y - pb[i + 2]
      if (d < lo) lo = d
      if (d > hi) hi = d
    }
  return lo === Infinity ? null : { lo, hi }
}

/** Fills card.lift for all moving cards; expects card.rise from shape(). */
export function stack(cards, dt) {
  frame++
  const moving = cards.filter((c) => c.awake)
  const ease = Math.exp(-dt * 12) // up at once, back down gently
  for (const c of moving) {
    c.base = Math.max(...c.pack.map((p) => (p.pack === c.pack ? p.rise ?? 0 : 0)))
    c.lift = c.base + c.push * ease
  }

  const rules = [] // [upper, lower, how much higher the upper one must be raised]
  for (const a of moving)
    for (const b of cards) {
      if (a === b || (b.awake && b.id < a.id) || a.pack === b.pack) continue
      if (Math.hypot(a.v.x - b.v.x, a.v.z - b.v.z) > REACH) continue
      if (still(a) && still(b)) continue
      const order = pileOrder(a, b)
      if (Math.abs(order) > 2) continue // the cards between them see to it
      if ((still(b) && order < 0) || (still(a) && order > 0)) continue // settling in under a card already at rest
      const gap = gapBetween(a, b)
      if (!gap) continue
      const key = a.id < b.id ? a.id * 52 + b.id : b.id * 52 + a.id
      const known = above.get(key)
      let over = order > 0 || (order === 0 && (known && known.frame === frame - 1
        ? known.top === a
        : (gap.lo + gap.hi) / 2 + a.lift - b.lift > 0))
      if (still(b)) over = true // cards at rest are never lifted by what slides under them
      else if (still(a)) over = false
      above.set(key, { top: over ? a : b, frame })
      rules.push(over ? [a, b, CLEAR - gap.lo] : [b, a, CLEAR + gap.hi])
    }

  // Work upwards from the table. Cards of one pack move as one; where the pairs
  // chase each other in a circle, the pair that closes it is let go.
  const under = new Map()
  for (const rule of rules) {
    const pack = rule[0].pack
    if (!under.has(pack)) under.set(pack, [])
    under.get(pack).push(rule)
  }
  const state = new Map() // pack -> 1 being raised, 2 done
  const raise = (pack) => {
    state.set(pack, 1)
    let extra = 0
    for (const [upper, lower, need] of under.get(pack) ?? []) {
      const seen = state.get(lower.pack)
      if (seen === 1) continue
      if (!seen) raise(lower.pack)
      extra = Math.max(extra, lower.lift + need - upper.lift)
    }
    extra = Math.min(extra, HIGHEST - (pack[0].lift - pack[0].base))
    if (extra > 0) for (const c of pack) if (c.awake && c.pack === pack) c.lift += extra
    state.set(pack, 2)
  }
  for (const pack of under.keys()) if (!state.has(pack)) raise(pack)
  // even a sudden obstacle takes a moment to climb
  for (const c of moving) c.lift = Math.max(c.base, Math.min(c.lift, c.base + c.push + dt * 9))
  for (const c of moving) c.push = c.lift - c.base < 4e-4 ? 0 : c.lift - c.base
  if (frame % 600 === 0) for (const [key, k] of above) if (k.frame < frame - 1) above.delete(key)
}
