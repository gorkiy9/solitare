import { SUITS, rankOf, suitOf } from './game.js'
import { RANKS } from './ranks.js'
import { CARD } from './phone.js'

// Card faces for phones: a large rank and suit that stay readable when a card is
// covered. Drawn at the size they are shown, in the units of the mock-up.
const RATIO = 1.4286
// the lamp makes red ink brighter, so it is mixed darker than it should look (#d03a28)
const INK = '#231f20', RED = '#ba3324', PAPER = '#f1e6cf'
export const SHAPES = { // in a 24 × 24 box
  spade: 'M12 1.5C15 6 22 9.5 22 14.6A4.9 4.9 0 0 1 13.4 17.8L14.2 22.5H9.8L10.6 17.8A4.9 4.9 0 0 1 2 14.6C2 9.5 9 6 12 1.5Z',
  heart: 'M12 21.5C9 17 2 13.5 2 8A5.3 5.3 0 0 1 12 5.6A5.3 5.3 0 0 1 22 8C22 13.5 15 17 12 21.5Z',
  club: 'M12 1.6A5 5 0 0 1 16.1 9.5A5 5 0 1 1 13.3 17.2L14.2 22.5H9.8L10.7 17.2A5 5 0 1 1 7.9 9.5A5 5 0 0 1 12 1.6Z',
  diamond: 'M12 1.5C14 5.5 17 9 20 12C17 15 14 18.5 12 22.5C10 18.5 7 15 4 12C7 9 10 5.5 12 1.5Z',
}
const COURT = { 11: 'jack', 12: 'queen', 13: 'king' }

export const courtName = (id) => (COURT[rankOf(id)] ? `${SUITS[suitOf(id)]}_${COURT[rankOf(id)]}` : null)

// All pictures a phone needs lie on one sheet, cards/phone.webp, packed by
// tools/build-phone.mjs: the figures four in a row, the back to the right of them.
export const COURTS = SUITS.flatMap((suit) => Object.values(COURT).map((rank) => `${suit}_${rank}`))
export const ART = { w: 240, h: 223 }
export const BACK = { x: 4 * ART.w, y: 0, w: 256, h: 366 }
export const SHEET = { w: BACK.x + BACK.w, h: 3 * ART.h }
export const artSpot = (name) => {
  const i = COURTS.indexOf(name)
  return { x: (i % 4) * ART.w, y: Math.floor(i / 4) * ART.h }
}

function shape(g, d, x, y, scale) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  g.fill(new Path2D(d))
  g.restore()
}

/** `width` in device pixels; `sheet` holds the pictures of the court cards. */
export function drawFace(id, width, sheet) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = Math.round(width * RATIO)
  const g = c.getContext('2d')
  g.scale(width / CARD, width / CARD)
  g.imageSmoothingQuality = 'high'
  const suit = SHAPES[SUITS[suitOf(id)]], rank = rankOf(id), h = CARD * RATIO
  g.fillStyle = PAPER
  g.fillRect(0, 0, CARD, h)
  g.fillStyle = suitOf(id) % 2 ? RED : INK
  const index = RANKS[{ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[rank] ?? rank]
  shape(g, index.d, index.x, index.y, 1)
  shape(g, suit, CARD - 17, 4, 14 / 24)
  const court = courtName(id)
  if (court) {
    // the figure begins below the strip that stays in view when the card is covered
    const x = 3, y = 29, w = CARD - 6, tall = h - y - 3
    const spot = artSpot(court)
    g.save()
    g.beginPath()
    g.roundRect(x, y, w, tall, 2)
    g.clip()
    g.drawImage(sheet, spot.x, spot.y, ART.w, ART.h, x, y, w, tall)
    g.restore()
    g.strokeStyle = 'rgba(110,88,60,.45)'
    g.lineWidth = 0.5
    g.beginPath()
    g.roundRect(x + 0.25, y + 0.25, w - 0.5, tall - 0.5, 2)
    g.stroke()
  } else shape(g, suit, CARD / 2 - 15, h - 38, 30 / 24)
  return c
}
