import { Card, GAP } from './card.js'

// A packet of cards moved, and turned over, in one hand. One card leads and the
// others keep their place in the packet, so the sheets stay parallel all the way.
const blocks = new Set()

/** `group` lies in one pile, bottom to top; it ends face down on `pile` at `x`, `z` from layer `base` up. */
export function sendBlock(group, { pile, x, z }, base, wait) {
  const n = group.length, flips = group[0].spot.faceUp
  send(group, group.map((c, i) => ({ pile, x, z, layer: base + (flips ? n - 1 - i : i), faceUp: false })), wait, Card.randomFlex(Math.max(n, 3)), false)
}

/** A row dealt in one sweep: the packet spreads like a ribbon, the top card going furthest. */
export function sendRibbon(group, homes, wait) {
  send(group, homes, wait, FLAT, true)
}
const FLAT = { a: 0, b: 0, c: 0, k0: 0, k1: 0, k2: 0, k3: 0, tx: 0, tz: 0, yaw: 0 }

function send(group, homes, wait, flex, ribbon) {
  const mid = group.length >> 1, lead = group[mid]
  const pack = [lead, ...group.filter((c) => c !== lead)] // shared by all of them
  const block = { lead, ribbon, side: Math.cos(lead.v.phi) > 0 ? 1 : -1, rest: [] }
  group.forEach((c, i) => {
    c.pack = pack
    c.block = block
    if (c === lead) return c.send(homes[i], { wait, flex })
    const from = c.spot
    Object.assign(c, { from, home: homes[i], wait, pending: null, awake: true, led: true })
    block.rest.push({ c, up: i - mid, ex: homes[i].x - homes[mid].x, ez: homes[i].z - homes[mid].z })
  })
  blocks.add(block)
  grip(block)
}

/** Remember how the packet lies just before it moves off. */
function grip(block) {
  const { lead, side, rest } = block
  block.left = 1
  block.way = Math.hypot(lead.v.x - lead.home.x, lead.v.z - lead.home.z)
  const sin = Math.sin(lead.v.phi) * side, cos = Math.cos(lead.v.phi) * side
  for (const r of rest) {
    r.off = {}
    for (const k in lead.v) r.off[k] = r.c.v[k] - lead.v[k]
    r.off.x += r.up * GAP * sin
    r.off.y -= r.up * GAP * cos
  }
}

/** Put the followers where the lead has taken them. */
export function moveBlocks(dt) {
  for (const block of blocks) {
    const { lead, side, rest, ribbon } = block
    if (lead.wait > 0) {
      for (const { c } of rest) c.wait = lead.wait
      grip(block)
      continue
    }
    const { way } = block
    // how much of the first spread is left: by distance, or by time when turned over on the spot
    const left = block.left = way > 0.3
      ? Math.min(block.left, Math.hypot(lead.v.x - lead.t.x, lead.v.z - lead.t.z) / way)
      : block.left * Math.exp(-dt * 14)
    const sin = Math.sin(lead.v.phi) * side, cos = Math.cos(lead.v.phi) * side
    const tight = ribbon ? Math.min(1, left * 6) : 1 // sheets part once they no longer overlap
    for (const { c, up, off, ex, ez } of rest) {
      c.wait = 0
      Object.assign(c.v, lead.v)
      Object.assign(c.s, lead.s)
      Object.assign(c.t, lead.t, { x: lead.t.x + ex, z: lead.t.z + ez, y: lead.t.y - lead.restY + c.restY })
      for (const k in off) c.v[k] += off[k] * left
      c.v.x += ex * (1 - left) - up * GAP * sin
      c.v.y += up * GAP * cos * tight + (c.restY - lead.restY) * (1 - tight)
      c.v.z += ez * (1 - left)
      c.packOff = off.z * left // the shared bend runs through the spread packet
      c.mode = lead.mode
      c.shine = lead.shine
      c.launch = { ...lead.launch, y: lead.launch.y + up * GAP }
    }
    if (ribbon && left < 0.1) {
      breakBlock(block)
      // each card lands with a flex of its own
      for (const c of [lead, ...rest.map((r) => r.c)]) {
        const { arc, ...f } = Card.randomFlex()
        c.arc = arc
        for (const k in f) c.s[k] += f[k] * 9
      }
    } else if (!lead.awake) {
      for (const { c } of rest) c.awake = false
      breakBlock(block)
    }
  }
}

/** Let the cards go on by themselves, from wherever they are. */
export function breakBlock(block) {
  if (!blocks.delete(block)) return
  const { lead, rest } = block
  for (const { c } of rest) {
    c.led = false
    c.pending = lead.pending
  }
  for (const c of [lead, ...rest.map((r) => r.c)]) {
    c.block = null
    c.pack = [c]
    c.packOff = c.packMid = 0
  }
}
export const breakBlocks = () => blocks.forEach(breakBlock)
