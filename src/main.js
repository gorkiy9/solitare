import * as THREE from 'three'
import { Game, SUITS, shuffle, suitOf, rankOf } from './game.js'
import { Card, W, H, GAP, reduced } from './card.js'
import { shuffledDeck } from './deal.js'
import { loadGame, saveGame } from './save.js'
import { breakBlock, breakBlocks, moveBlocks, sendBlock, sendRibbon } from './block.js'
import { stack } from './stacking.js'
import { HOVER, OPEN, REST } from './corner.js'
import { Scene } from './scene.js'
import { FAN_DOWN, FAN_UP, fanOut, measureStage, TOP } from './phone.js'
import { BACK, courtName, drawFace } from './faces.js'
import { loadSounds, play as sound, playFanfare, stopFanfare, unlock } from './sound.js'
import { ACCENTS } from './fanfare.js'
import { Confetti } from './confetti.js'

// Distances between the cards, in card widths. Phones have their own, see phone.js.
const DESKTOP = { stepX: 1.13, columnsZ: H + 0.24, fanUp: 0.36, fanDown: 0.16 }
const phoneSpacing = ({ unit, gap, rowGap }) =>
  ({ stepX: 1 + gap / unit, columnsZ: H + rowGap / unit, fanUp: FAN_UP, fanDown: FAN_DOWN })
let space = DESKTOP
const TOP_Z = 0
const HOLD = 0.62
const STREWN = 'x' // piles of one, thrown about after a win

const canvasEl = document.getElementById('table')
const restartEl = document.getElementById('restart')
const messageEl = document.getElementById('message')
const confirmEl = document.getElementById('confirm')
const dimEl = document.getElementById('dim')
const themeEl = document.querySelector('meta[name=theme-color]')
const colX = (i) => (i - 3) * space.stepX

let stage = measureStage()
const scene = new Scene(canvasEl)
const confetti = new Confetti(document.getElementById('confetti'))
const game = new Game(shuffledDeck())
const resumed = loadGame(game) // a reload continues the same game
if (!resumed) saveGame(game)
let cards = []
let maxFan = 3.2
let timers = [] // run on the frame clock, so a hidden tab just pauses
let drag = null
let hovered = null
let lastTap = { id: -1, time: 0 }
let dirty = true
let clock = 0
let gathering = false // cards are on their way back to the deck
let pressing = null // pointer holding the restart corner
let pressedAt = null // where it took hold
let pulled = false // and whether it has moved since

// ---------- where everything lies ----------
function layout() {
  const homes = []
  game.stock.forEach((id, i) => (homes[id] = { pile: 's', x: colX(0), z: TOP_Z, layer: i }))
  game.waste.forEach((id, i) => (homes[id] = { pile: 'w', x: colX(1), z: TOP_Z, layer: i }))
  game.foundations.forEach((f, k) =>
    f.forEach((id, i) => (homes[id] = { pile: 'f' + k, x: colX(3 + k), z: TOP_Z, layer: i })))
  game.tableau.forEach((t, k) => {
    // columns above the folded corner stop short of it
    const floor = scene.corner.floor(colX(k) + W / 2 + 0.06)
    const room = Math.min(maxFan, Math.max(stage.phone ? 0.3 : 1.8, floor - 0.1 - H / 2 - space.columnsZ))
    const gaps = fanOut(t.map((id) => game.faceUp.has(id)), space.fanUp, space.fanDown, room)
    let z = space.columnsZ
    t.forEach((id, i) => {
      z += gaps[i]
      homes[id] = { pile: 't' + k, x: colX(k), z, layer: i }
    })
  })
  homes.forEach((h, id) => (h.faceUp = game.faceUp.has(id)))
  return homes
}

/** Send every card whose place changed to its new place. */
function sync({ wait = () => 0, flexOf = () => undefined } = {}) {
  layout().forEach((home, id) => {
    const card = cards[id], old = card.home
    if (drag?.run.includes(id)) return
    if (closed.has(id) && old.pile === home.pile && old.layer === home.layer) return // its turn will come
    const same = old.pile === home.pile && old.layer === home.layer && old.faceUp === home.faceUp
    if (same && Math.abs(old.x - home.x) + Math.abs(old.z - home.z) < 1e-4 && card.mode !== 'held') return
    const slide = old.pile === home.pile && old.faceUp === home.faceUp && card.mode !== 'held'
    if (card.mode !== 'held') loosen(card)
    card.send(home, { wait: wait(id), flex: flexOf(id), slide })
  })
  dirty = true
}

function loosen(card) {
  if (card.block) breakBlock(card.block)
  card.pack = [card]
  card.packOff = card.packMid = 0
}

// ---------- sound: one voice per hand movement, not per card ----------
Card.onMove = (card) => {
  if (card.pack[0] !== card) return
  // a card opening where it lies is silent: no hand moved it
  if (card.home.faceUp && !card.from.faceUp && card.home.pile === card.from.pile) return
  sound('slide', { pan: card.v.x / 5, gain: Math.hypot(card.t.x - card.v.x, card.t.z - card.v.z) < 0.05 ? 0.5 : 0.8 })
}

const after = (delay, run) => timers.push({ at: clock + delay, run })

// ---------- dealing ----------
const ROW_TIME = 0.17

/** Row by row, as the cards leave the top of the deck: the far column first. */
const rows = () => Array.from({ length: 7 }, (_, r) => game.tableau.map((t) => t[r]).filter((id) => id !== undefined).reverse())

const closed = new Set() // dealt, but not turned face up yet

function dealOut() {
  const homes = layout()
  // everything lands face down; the last card of each column is turned over once
  // no row is flying above it any more
  const open = game.tableau.map((t) => t.at(-1))
  for (const id of open) {
    closed.add(id)
    homes[id] = { ...homes[id], faceUp: false }
  }
  const dealt = reduced.matches ? 0.3 : 6 * ROW_TIME + 0.3
  open.forEach((id, i) => after(dealt + (reduced.matches ? 0 : i * 0.045), () => {
    closed.delete(id)
    sync()
  }))
  rows().forEach((row, r) => {
    const bottomUp = [...row].reverse()
    bottomUp.forEach((id) => loosen(cards[id]))
    sendRibbon(bottomUp.map((id) => cards[id]), bottomUp.map((id) => homes[id]), reduced.matches ? r * 0.02 : r * ROW_TIME)
  })
  dirty = true
}

/** The layer each card has in the deck just before dealing. */
function deckHomes() {
  return [...game.stock, ...rows().flat().reverse()].map((id, layer) => [id, { pile: 's', x: colX(0), z: TOP_Z, layer, faceUp: false }])
}

function restart() {
  unlock()
  if (!cards.length) return
  drag = null
  setHover(null)
  document.body.classList.remove('dragging')
  timers = []
  closed.clear()
  gathering = true
  messageEl.textContent = ''
  stopFanfare()
  game.deal(shuffledDeck())
  saveGame(game)
  breakBlocks()
  // cards still waiting in the deck for the last deal stay there
  for (const c of cards) if (c.wait > 0) Object.assign(c, { home: c.from, wait: 0, pending: null })
  // cards thrown about after a win are turned over on their way to the deck
  if (cards.some(isStrewn)) return gather()
  const piles = [...Map.groupBy([...cards].sort((a, b) => a.spot.layer - b.spot.layer), (c) => c.spot.pile).values()]
  // first the open cards turn over where they lie
  let open = false
  for (const pile of piles) {
    const group = pile.filter((c) => c.spot.faceUp)
    if (!group.length) continue
    open = true
    group.forEach(loosen)
    const { pile: name, x, z } = group[0].spot
    sendBlock(group, { pile: name, x, z }, pile.length - group.length, 0)
  }
  after(!open ? 0 : reduced.matches ? 0.2 : 0.36, gather)
}

const isStrewn = (card) => card.spot.pile.startsWith(STREWN)

/** The nearest pile is picked up first and each next one lands on top of it. */
function gather() {
  breakBlocks()
  const deck = { pile: 's', x: colX(0), z: TOP_Z }
  const piles = Map.groupBy([...cards].sort((a, b) => a.spot.layer - b.spot.layer), (c) => c.spot.pile)
  let base = piles.get('s')?.length ?? 0
  piles.delete('s')
  const far = ([c]) => Math.hypot(c.spot.x - deck.x, c.spot.z - deck.z)
  const queue = [...piles.values()].sort((a, b) => far(a) - far(b))
  if (cards.some(isStrewn)) {
    // nothing is pulled out from under another card, and no card unwinds its spins
    queue.sort((a, b) => b[0].spot.layer - a[0].spot.layer)
    for (const c of cards) c.v.yaw = Math.atan2(Math.sin(c.v.yaw), Math.cos(c.v.yaw))
  }
  const step = reduced.matches ? 0 : Math.min(0.06, 0.5 / queue.length)
  queue.forEach((pile, i) => {
    sendBlock(pile, deck, base, i * step)
    base += pile.length
  })
  after(reduced.matches ? 0.35 : queue.length * step + 0.35, () => {
    gathering = false
    becomeNewDeck()
    dealOut()
  })
}

/** All backs look alike, so the gathered cards simply take each other's places. */
function becomeNewDeck() {
  breakBlocks()
  const byLayer = [...cards].sort((a, b) => a.home.layer - b.home.layer)
    .map(({ v, s, t, mode, lift, push, restYaw, shine }) => ({ v, s, t, mode, lift, push, restYaw, shine }))
  for (const [id, home] of deckHomes()) {
    loosen(cards[id])
    Object.assign(cards[id], byLayer[home.layer], { home, wait: 0, pending: null, awake: true })
  }
}

// ---------- picking ----------
const ray = new THREE.Raycaster()
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0))
const hit = new THREE.Vector3()
const pointer = new THREE.Vector2()

function aim(e) {
  // on a phone the canvas begins above the window, see phone.js
  pointer.set((e.clientX / stage.width) * 2 - 1, 1 - ((e.clientY + scrollY) / stage.height) * 2)
  ray.setFromCamera(pointer, scene.camera)
}
function atHeight(y) {
  plane.constant = -y
  return ray.ray.intersectPlane(plane, hit)
}
function cardUnder() {
  const order = [...cards].sort((a, b) => b.v.y - a.v.y)
  return order.find((c) => atHeight(c.v.y) && c.contains(hit.x, hit.z)) ?? null
}
const overStock = () => {
  atHeight(0)
  return Math.abs(hit.x - colX(0)) < W / 2 && Math.abs(hit.z - TOP_Z) < H / 2
}

function setHover(card) {
  if (hovered === card) return
  if (hovered) hovered.hover = 0
  hovered = card
  if (!card) return
  card.hover = 1
  card.hoverCorner = (card.localY > 0 ? 0 : 2) + (card.localX > 0 ? 0 : 1)
  card.awake = true
}

// ---------- moves ----------
function drawFromStock() {
  if (game.stock.length) sound('lift', { pan: colX(0) / 5 })
  const result = game.draw()
  saveGame(game)
  if (result === 'recycle') {
    // the whole waste is turned over at once
    const waste = [...game.stock].reverse().map((id) => cards[id])
    waste.forEach(loosen)
    sendBlock(waste, { pile: 's', x: colX(0), z: TOP_Z }, 0, 0)
  } else if (result) sync()
}

function play(id, target, flex) {
  const result = game.move(id, target)
  if (!result) return false
  saveGame(game)
  sync({
    flexOf: (c) => (result.moved.includes(c) ? flex : undefined),
    // a card taken back waits in the hand while the one under it turns face down
    wait: (c) => (c === result.revealed ? 0.1 : result.hidden !== null && result.moved.includes(c) ? 0.3 : 0),
  })
  if (game.won) celebrate()
  else if (game.solved && !gathering) finish()
  return true
}

/** The rest is only sorting, so the cards go to the foundations by themselves, faster and faster. */
function finish() {
  gathering = true // the table is out of the player's hands; only the restart corner still works
  setHover(null)
  let pause = 0.16
  const next = () => {
    if (confirmEl.open) return after(0.2, next) // the player is being asked about a restart
    const { id, target } = game.nextHome()
    play(id, target)
    if (game.won) return
    after(pause, next)
    pause = Math.max(0.075, pause * 0.95)
  }
  after(0.4, next) // the player's own card lands first
}

/** Fanfare and confetti, then the finished piles burst across the whole table, then a new game is dealt from them. */
function celebrate() {
  messageEl.textContent = 'Пасьянс сошёлся' // not shown, only for screen readers
  playFanfare()
  gathering = true // the table is out of the player's hands; only the restart corner still works
  setHover(null)
  if (reduced.matches) {
    confetti.scatter()
    return after(3.2, restart)
  }
  for (const accent of ACCENTS) after(accent, () => confetti.burst())
  after(CHEER_TIME, () => {
    const places = strewn()
    // kings first, one from each pile in turn; hesitant at first, then faster and faster
    const order = game.foundations[0].flatMap((_, i) => game.foundations.map((f) => f[12 - i]))
    order.forEach((id, i) => after(THROW_TIME * (i / 51) ** 0.7, () => {
      const card = cards[id], home = places[i]
      loosen(card)
      card.send(home, { flex: { ...Card.randomFlex(), yaw: home.yaw }, glide: 4.5 })
    }))
    after(THROW_TIME + 1.5, restart)
  })
}
const CHEER_TIME = 1.8
const THROW_TIME = 1.5

/** 52 places spread evenly but untidily over everything visible, clear of the folded corner. */
function strewn() {
  const a = onTable(0, stage.top * 0.5), b = onTable(stage.width, stage.bottom)
  const width = b.x - a.x, depth = b.z - a.z
  const reach = Math.hypot(W, H) / 2
  let spots = []
  for (let n = 52; spots.length < 52; n += 4) {
    const columns = Math.max(1, Math.round(Math.sqrt((n * width * H) / (depth * W))))
    const lines = Math.ceil(n / columns)
    spots = Array.from({ length: columns * lines }, (_, i) => ({
      x: a.x + ((i % columns) + 0.5 + (Math.random() - 0.5) * 0.8) * (width / columns),
      z: a.z + (Math.floor(i / columns) + 0.5 + (Math.random() - 0.5) * 0.8) * (depth / lines),
    })).filter((p) => {
      const cut = scene.corner.floor(p.x + reach)
      return cut > b.z - 0.01 || p.z + reach < cut
    })
  }
  const places = shuffle().map((i) => spots[Math.floor((i * spots.length) / 52)])
  places.forEach((p, i) => {
    // each card lies on top of the ones thrown there before it
    const under = places.slice(0, i).filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < reach * 2)
    p.layer = Math.max(-1, ...under.map((q) => q.layer)) + 1
    p.pile = STREWN + i
    p.faceUp = true
    p.yaw = (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 5)
  })
  return places
}

// Phones allow sound when the finger lifts, not when it lands.
for (const lift of ['pointerup', 'touchend']) window.addEventListener(lift, unlock, { capture: true, passive: true })

// ---------- drag ----------
canvasEl.addEventListener('pointerdown', (e) => {
  unlock()
  if (!cards.length || drag || pressing !== null || (e.pointerType === 'mouse' && e.button !== 0)) return
  aim(e)
  const card = cardUnder()
  const corner = !card && onCorner(e.pointerType === 'mouse' ? 0 : 0.06)
  if ((gathering || (card && closed.has(card.id))) && !corner) return
  if ((card && game.stock.includes(card.id)) || (!card && overStock())) {
    lastTap.id = -1
    drawFromStock()
    return
  }
  if (corner) {
    pressing = e.pointerId
    pulled = false
    pressedAt = { x: e.clientX, y: e.clientY }
    canvasEl.setPointerCapture(e.pointerId)
    atHeight(scene.corner.height)
    scene.corner.grab(hit.x, hit.z)
    setHover(null)
    canvasEl.style.cursor = 'grabbing'
    return
  }
  if (!card) return
  const run = game.grab(card.id)
  if (!run.length) return
  canvasEl.setPointerCapture(e.pointerId)
  setHover(null)

  const pack = run.map((id) => cards[id])
  const flex = Card.randomFlex(run.length)
  // fingers lift the side they hold
  const soft = reduced.matches ? 0.2 : 1
  flex.tx += card.localY * 0.06 * soft
  flex.tz += card.localX * 0.08 * soft
  const span = card.home.z
  pack.forEach(loosen)
  pack.forEach((c) => {
    c.pack = pack
    c.packOff = c.home.z - span
    c.wait = 0
    c.pending = null
    c.mode = 'held'
    c.awake = true
  })
  const mid = pack.at(-1).packOff / 2
  pack.forEach((c) => { c.packMid = mid; c.flex({ ...flex }) })
  atHeight(card.v.y)
  drag = {
    id: card.id, run, pack, flex, pointerId: e.pointerId,
    dx: card.v.x - hit.x, dz: card.v.z - hit.z,
    x: e.clientX, y: e.clientY, time: performance.now(), moved: false,
    vx: 0, vz: 0,
  }
  sound('lift', { pan: card.v.x / 5 })
  document.body.classList.add('dragging')
  canvasEl.style.cursor = 'grabbing'
  dirty = true
})

canvasEl.addEventListener('pointermove', (e) => {
  if (drag) {
    if (e.pointerId !== drag.pointerId) return
    aim(e)
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true
    return
  }
  if (pressing !== null) {
    if (e.pointerId !== pressing) return
    if (Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) > 6) pulled = true
    aim(e)
    if (atHeight(scene.corner.height)) scene.corner.pull(hit.x, hit.z)
    return
  }
  if (e.pointerType !== 'mouse') return
  aim(e)
  let card = cardUnder()
  const covered = !!card
  if (gathering) {
    card = null
    setHover(null)
  }
  const onStock = gathering ? false : card ? game.stock.includes(card.id) : overStock()
  const run = card && !onStock ? game.grab(card.id) : []
  const corner = !covered && !onStock && onCorner()
  scene.corner.target = corner ? Math.max(HOVER, cornerRest()) : cornerRest()
  canvasEl.style.cursor = onStock ? 'pointer' : corner || run.length ? 'grab' : ''
  setHover(run.length === 1 && card.mode === 'rest' ? card : hovered === card && run.length === 1 ? card : null)
})
canvasEl.addEventListener('pointerleave', () => {
  setHover(null)
  if (pressing === null) scene.corner.target = cornerRest()
})

function letGoOfCorner(e, cancelled) {
  if (e.pointerId !== pressing) return
  pressing = null
  canvasEl.style.cursor = ''
  // pulled far enough to see the sign; bringing it back before letting go cancels
  const enough = !cancelled && pulled && scene.corner.target >= OPEN
  if (enough) askToRestart()
  scene.corner.letGo(cornerRest())
  if (!cancelled && !pulled && !reduced.matches) scene.corner.flutter()
}
canvasEl.addEventListener('pointerup', (e) => letGoOfCorner(e, false))
canvasEl.addEventListener('pointercancel', (e) => letGoOfCorner(e, true))
canvasEl.addEventListener('lostpointercapture', (e) => letGoOfCorner(e, true))

function holdFrame(dt) {
  const [lead] = drag.pack
  ray.setFromCamera(pointer, scene.camera)
  if (!atHeight(lead.v.y)) return
  const x = hit.x + drag.dx, z = hit.z + drag.dz
  if (dt > 0) {
    const k = 1 - Math.exp(-dt * 18)
    drag.vx += ((x - lead.v.x) / dt - drag.vx) * k
    drag.vz += ((z - lead.v.z) / dt - drag.vz) * k
  }
  const soft = reduced.matches ? 0.2 : 1
  const lim = (v, m) => Math.max(-m, Math.min(m, v)) * soft
  const thin = 1 / drag.pack.length
  drag.pack.forEach((c, i) => {
    const sin = Math.sin(lead.v.yaw), cos = Math.cos(lead.v.yaw)
    c.v.x = x + c.packOff * sin
    c.v.z = z + c.packOff * cos
    c.t.y = HOLD + i * GAP
    if (i) {
      c.v.y = lead.v.y + i * GAP
      for (const k of ['a', 'b', 'c']) c.v[k] = lead.v[k] // sheets in one hand bend as one
    }
    c.s.x = drag.vx
    c.s.z = drag.vz
    // air pushes the leading edge up and curls the sheet
    c.t.tz = drag.flex.tz + lim(drag.vx * 0.012, 0.15)
    c.t.tx = drag.flex.tx + lim(-drag.vz * 0.012, 0.12) * Math.max(thin, 0.4)
    c.t.a = drag.flex.a + lim(Math.abs(drag.vx) * 0.005, 0.07) * thin
    c.t.c = drag.flex.c + lim(Math.abs(drag.vz) * 0.004, 0.05) * thin * thin
  })
}

function dropTarget() {
  const lead = drag.pack[0]
  let best = null, bestScore = Infinity
  const consider = (pile, x, z) => {
    const dx = Math.abs(lead.v.x - x), dz = Math.abs(lead.v.z - z)
    if (dx > W * 0.85 || dz > H * 0.85 || dx + dz * 0.5 >= bestScore) return
    if (!game.canDrop(drag.id, pile)) return
    // taking a card back has to be meant, a small slip towards the old place is not enough
    if (dx > W * 0.6 && !game.fits(drag.id, pile)) return
    best = pile
    bestScore = dx + dz * 0.5
  }
  consider(game.stock, colX(0), TOP_Z)
  game.foundations.forEach((f, i) => consider(f, colX(3 + i), TOP_Z))
  game.tableau.forEach((t, i) => {
    const end = t.length ? cards[t.at(-1)].home.z : space.columnsZ
    // anywhere along the column counts
    consider(t, colX(i), Math.max(space.columnsZ, Math.min(end + space.fanUp, lead.v.z)))
  })
  return best
}

function release(e, cancelled) {
  if (!drag || e.pointerId !== drag.pointerId) return
  const { id, run, pack } = drag
  const now = performance.now()
  const tap = !cancelled && !drag.moved && now - drag.time < 350
  let target = !cancelled && drag.moved ? dropTarget() : null
  if (tap) {
    if (lastTap.id === id && now - lastTap.time < 420) {
      target = game.autoTarget(id)
      lastTap.id = -1
    } else lastTap = { id, time: now }
  }
  // let go with a new flex, shared by the whole run so the sheets stay together
  const flex = Card.randomFlex(run.length)
  drag = null
  document.body.classList.remove('dragging')
  canvasEl.style.cursor = ''
  if (!target || !play(id, target, flex)) {
    const homes = layout()
    pack.forEach((c) => c.send(homes[c.id], { flex }))
  }
  dirty = true
}
canvasEl.addEventListener('pointerup', (e) => release(e, false))
canvasEl.addEventListener('pointercancel', (e) => release(e, true))
canvasEl.addEventListener('lostpointercapture', (e) => release(e, true))
canvasEl.addEventListener('contextmenu', (e) => e.preventDefault())

// ---------- restart button ----------
// Mouse and touch pull the corner of the cloth itself, so a card held over it wins.
// The DOM button gives it its size, the keyboard and screen readers: keyboard
// focus opens the corner to show the sign, Enter asks to restart.
restartEl.addEventListener('click', () => askToRestart(true))
for (const type of ['focus', 'blur'])
  restartEl.addEventListener(type, () => { if (pressing === null) scene.corner.target = cornerRest() })

/** A game in progress is not thrown away by accident; a finished one has nothing to lose. */
function askToRestart(instant = false) {
  if (!cards.length || confirmEl.open) return
  if (game.won) return restart()
  document.documentElement.classList.toggle('instant', instant)
  document.documentElement.classList.add('asking')
  setHover(null)
  confirmEl.show()
  if (!instant) confirmEl.focus({ preventScroll: true }) // the ring on a button is for the keyboard
  canvasEl.inert = restartEl.inert = true
}

function stopAsking() {
  if (!confirmEl.open) return
  document.documentElement.classList.remove('asking')
  canvasEl.inert = restartEl.inert = false
  confirmEl.close() // the focus goes back to where it was
  scene.corner.target = cornerRest()
}

confirmEl.addEventListener('click', (e) => {
  const answer = e.target.closest('button')?.value
  if (!answer) return
  stopAsking()
  if (answer === 'restart') restart()
})
// a press beside the card or Escape means "no"
dimEl.addEventListener('click', stopAsking)
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') stopAsking() })

/** The corner stays open, sign in view, while the question is on the table. */
function cornerRest() {
  return confirmEl.open || restartEl.matches(':focus-visible') ? OPEN : REST
}

function onCorner(reach = 0) {
  return !!atHeight(0) && scene.corner.contains(hit.x, hit.z, reach)
}

/** The point of the table seen at a point of the canvas. */
function onTable(px, py) {
  ray.setFromCamera(new THREE.Vector2((px / stage.width) * 2 - 1, 1 - (py / stage.height) * 2), scene.camera)
  return atHeight(0).clone()
}

function placeButton() {
  const corner = onTable(stage.width, stage.bottom)
  scene.corner.place(corner.x, corner.z, corner.x - onTable(stage.width - restartEl.offsetWidth, stage.bottom).x, scene.camera.position)
  scene.corner.setHem(!!stage.hem)
}

function resize() {
  const wasPhone = stage.phone
  stage = measureStage()
  document.documentElement.classList.toggle('phone', stage.phone)
  document.documentElement.style.setProperty('--stage', `${stage.height}px`)
  document.documentElement.style.setProperty('--middle', `${stage.above + innerHeight / 2}px`) // of what is in view
  // older Safari and Android colour the status bar themselves; it should continue the cloth
  themeEl.content = stage.phone ? '#065e32' : '#0b4a2c'
  pin()
  space = stage.phone ? phoneSpacing(stage) : DESKTOP
  scene.arrange(colX, space.columnsZ)
  scene.resize(stage.width, stage.height, stage.phone ? sharpest : 2)
  if (stage.phone) {
    scene.fitPhone(stage)
    // the corner limits a column too, see layout()
    maxFan = (stage.cardsEnd - stage.top - TOP) / stage.unit - H - space.columnsZ
  } else fitDesktop()
  placeButton()
  if (cards.length && (stage.phone !== wasPhone || tooCoarse())) dress().catch(console.error)
  if (cards.length && !timers.length) sync()
  dirty = true
}

/** The page never scrolls by itself: it stays where the canvas reaches under both bars. */
function pin() {
  if (scrollY !== stage.above) scrollTo(0, stage.above)
}

function fitDesktop() {
  const x = colX(6) + W / 2
  const bounds = (fan) => ({ x0: -x, x1: x, z0: TOP_Z - H / 2, z1: space.columnsZ + H / 2 + fan })
  // tall screens have room for longer columns; use it without shrinking the cards
  const base = scene.fit(stage.width, stage.height, bounds(3.2))
  maxFan = 3.2
  for (const fan of [6, 5.2, 4.4, 3.8])
    if (scene.fit(stage.width, stage.height, bounds(fan)) < base * 1.015) { maxFan = fan; break }
  if (maxFan === 3.2) scene.fit(stage.width, stage.height, bounds(3.2))
}
history.scrollRestoration = 'manual'
addEventListener('resize', resize)
// Opened on its side, Safari first gives the page a narrower window and then widens it
// without a resize event; the canvas grows with it and would stretch the picture.
new ResizeObserver(() => {
  if (Math.abs(canvasEl.clientWidth - stage.width) >= 1) resize()
}).observe(canvasEl)
addEventListener('scroll', pin)
addEventListener('pageshow', pin)

// ---------- frame ----------
let previous = 0
let sharpest = 3 // small phone cards need every pixel, as long as the phone keeps up
let pace = 0, streak = 0
function keepUp(gap, drawn) {
  if (!stage.phone || sharpest < 3 || !drawn || gap > 200) return (streak = 0)
  pace = streak ? pace + (gap - pace) * 0.06 : 12
  if (++streak < 45 || pace < 22) return
  sharpest = 2
  scene.resize(stage.width, stage.height, sharpest)
  dirty = true
}
function frame(now) {
  requestAnimationFrame(frame)
  const gap = now - previous
  previous = now
  keepUp(gap, update(Math.min(0.034, gap / 1000)))
}

function update(dt) {
  clock += dt
  const due = timers.filter((t) => t.at <= clock)
  if (due.length) {
    timers = timers.filter((t) => t.at > clock)
    due.forEach((t) => t.run())
  }
  confetti.step(dt)
  if (scene.corner.step(dt, reduced.matches)) dirty = true
  const active = cards.filter((c) => c.awake)
  if (!active.length && !dirty) return false
  for (const c of active) if (!c.led || c.wait > 0) c.step(dt)
  moveBlocks(dt)
  if (drag) holdFrame(dt)
  for (const c of active) c.rise = c.shape()
  stack(cards, dt)
  for (const c of active) c.place()
  trim()
  scene.render()
  dirty = false
  return true
}

/** Cards deep in a squared pile are drawn as edges only; on the desktop slivers of them show. */
function trim() {
  const covered = new Map()
  if (stage.phone)
    for (const c of cards)
      if (!c.awake && !c.spot.pile.startsWith('t')) {
        const top = covered.get(c.spot.pile) ?? []
        covered.set(c.spot.pile, [...top, c.spot.layer].sort((a, b) => b - a).slice(0, 2))
      }
  for (const c of cards) c.trim(c.spot.layer < (covered.get(c.spot.pile)?.[1] ?? 0))
}

// ---------- start ----------
async function load(name) {
  const img = new Image()
  // not decode(): browsers may hold it back while the tab is in the background
  await new Promise((ok, fail) => {
    img.onload = ok
    img.onerror = () => fail(new Error(`card image missing: ${name}`))
    img.src = `${import.meta.env.BASE_URL}cards/${name}.webp`
  })
  return img
}

// the two looks of the deck; only the one in use is loaded
const decks = {}
const shownWidth = () => stage.unit * Math.min(devicePixelRatio, 3)
let drawnWidth = 0 // of the phone faces, in device pixels
/** The phone faces were drawn for smaller cards: the screen was turned or the window widened. */
const tooCoarse = () => stage.phone && shownWidth() > drawnWidth + 1
const deckFor = (phone) => (decks[phone] ??= (phone ? phoneDeck() : desktopDeck()).catch((err) => {
  delete decks[phone]
  throw err
}))

async function desktopDeck() {
  const names = Array.from({ length: 52 }, (_, id) => courtName(id) ?? `${SUITS[suitOf(id)]}_${rankOf(id)}`)
  const [back, ...faces] = await Promise.all(['back', ...names].map(async (n) => scene.cardTexture(await load(n))))
  return { back, faces }
}

async function phoneDeck() {
  // a little finer than the screen, so a card lying askew stays crisp
  const width = drawnWidth = Math.round(shownWidth() * 1.25)
  const ids = Array.from({ length: 52 }, (_, id) => id)
  const sheet = await load('phone') // index.html asks for it early, while the script is still on its way
  const back = Object.assign(document.createElement('canvas'), { width, height: Math.round(width * H) })
  const g = back.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(sheet, BACK.x, BACK.y, BACK.w, BACK.h, 0, 0, back.width, back.height)
  return { back: scene.phoneTexture(back), faces: ids.map((id) => scene.phoneTexture(drawFace(id, width, sheet))) }
}

/** Put the right faces on the cards, also after the phone is turned. */
async function dress() {
  const { phone } = stage
  if (tooCoarse()) delete decks[phone]
  const { back, faces } = await deckFor(phone)
  if (phone !== stage.phone) return
  for (const c of cards) c.dress(faces[c.id], back, phone)
  dirty = true
}

async function start() {
  resize()
  scene.render()
  const { phone } = stage
  const { back, faces } = await deckFor(phone)
  // Only now, so the sounds do not hold up the cards. The game is fine without
  // them, so a failure here only gets logged.
  loadSounds(`${import.meta.env.BASE_URL}sounds/`).catch(console.warn)
  cards = faces.map((f, id) => new Card(id, f, back, phone))
  if (phone !== stage.phone) dress().catch(console.error) // turned while loading
  for (const c of cards) c.mesh.traverse((part) => {
    for (const m of [part.material ?? []].flat()) Object.assign(m, { clippingPlanes: [scene.corner.cardCut], clipShadows: true })
  })
  // a resumed game is already lying on the table; a new one starts as a deck
  for (const [id, home] of resumed ? layout().entries() : deckHomes()) {
    const c = cards[id]
    c.home = home
    c.mode = 'rest'
    Object.assign(c.v, { x: home.x, y: c.restY, z: home.z })
    Object.assign(c.t, { x: home.x, y: c.restY, z: home.z })
    c.v.phi = c.t.phi = home.faceUp ? 0 : Math.PI
    scene.scene.add(c.mesh)
  }
  if (!resumed) after(0.25, dealOut)
  else if (game.won) celebrate()
  else if (game.solved) finish()
  requestAnimationFrame((t) => { previous = t; frame(t) })
}

start().catch((err) => {
  console.error(err)
  messageEl.textContent = 'Не удалось загрузить карты. Обновите страницу.'
  messageEl.classList.add('shown')
})

// A tuning tool, not part of the game: open the page with ?sound
if (new URLSearchParams(location.search).has('sound'))
  import('./sound-panel.js').then((m) => m.openPanel())

if (import.meta.env.DEV) window.__solitaire = { game, scene, sync, celebrate, update, get cards() { return cards } }
