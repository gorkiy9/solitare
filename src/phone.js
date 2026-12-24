// Everything measured on the phone mock-up: a screen 402 wide, cards 370 / 7 wide.
// Gaps stay the same on every phone, the card takes the rest of the width and
// whatever belongs to the card (how far it is covered, its face) scales with it.
export const SIDE = 4, TOP = 8, GAP_X = 4
export const CARD = (402 - 2 * SIDE - 6 * GAP_X) / 7
export const ROW_GAP = 23 / CARD // between the top row and the columns, in card widths
export const FAN_UP = 28 / CARD
export const FAN_DOWN = 12 / CARD
export const HEM = 24 // upright the cloth ends this far above the address bar, wood goes on below
const MARGIN = 8 // on its side the cloth fills the screen; the cards stop this far above the home indicator

// not innerWidth: Safari opened on its side reports the old one for a moment after the page has widened
const pageWidth = () => document.documentElement.clientWidth
export const isPhone = () => pageWidth() <= 1000 // a phone lying on its side too

const RATIO = 1.4286 // card height to width
const FAN = 2 // room for the columns to fan out on a low screen, in card widths
const LOW_ROW_GAP = 12, LOW_GAP = 16, CORNER = 140 // in pixels, as is the room the folded corner takes

/**
 * Card width and the gaps, in pixels, for a table this wide with `tall` pixels for the cards.
 * Upright the cards fill the width. On its side the height decides, and the cards stand
 * in the middle, clear of the folded corner.
 */
export function cardSize(width, tall) {
  const wide = (width - 2 * SIDE - 6 * GAP_X) / 7
  const low = (tall - LOW_ROW_GAP) / (2 * RATIO + FAN + 0.1)
  if (wide <= low) return { unit: wide, gap: GAP_X, rowGap: ROW_GAP * wide }
  const gap = Math.max(GAP_X, Math.min(LOW_GAP, (width - 2 * CORNER - 7 * low) / 6))
  return { unit: low, gap, rowGap: LOW_ROW_GAP }
}

const LEAST = 0.3 // how far one kind of card closes up before the other has to

/**
 * Distances between the cards of a column, closed up to fit into `room`. The face-down
 * cards give way first, so the ranks of the open ones stay readable for longer.
 * `open[i]` tells whether card i lies face up.
 */
export function fanOut(open, up, down, room) {
  const covered = open.slice(0, -1)
  const ups = covered.filter(Boolean).length * up, downs = covered.filter((o) => !o).length * down
  let u = 1, d = 1
  if (ups + downs > room) {
    if (room < (ups + downs) * LEAST) u = d = Math.max(0, room) / (ups + downs)
    else {
      if (downs) d = Math.min(1, Math.max(LEAST, (room - ups) / downs))
      if (ups) u = (room - downs * d) / ups
    }
  }
  return open.map((_, i) => (i === 0 ? 0 : open[i - 1] ? up * u : down * d))
}

/** Safe area insets: zero in a browser tab, real ones in a home screen app. */
function insets() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)'
  document.body.append(probe)
  const { paddingTop, paddingBottom } = getComputedStyle(probe)
  probe.remove()
  return { top: parseFloat(paddingTop) || 0, bottom: parseFloat(paddingBottom) || 0 }
}

// Safari cuts fixed elements at its bars and paints flat colour behind them, but the
// page itself shows through when it is scrolled there. So on an iPhone,
// in a tab and in a home screen app, the canvas is taller than the window at both
// ends and the page stays scrolled by `above`.
const UNDER_TOP = 72, UNDER_BOTTOM = 104
// In a home screen app iOS blurs the page under the status bar and some 40px below it;
// the cards hang clear of that, so only plain cloth is blurred.
const CLEAR = 32
const underBars = () => CSS.supports('-webkit-touch-callout', 'none')

/** The canvas and the part of it the player sees; all in CSS pixels. */
export function measureStage() {
  const width = pageWidth(), phone = isPhone()
  if (!phone) return { phone, width, height: innerHeight, above: 0, top: 0, bottom: innerHeight }
  const inset = insets(), bars = underBars()
  const above = bars ? UNDER_TOP : 0, below = bars ? UNDER_BOTTOM : 0
  const upright = innerHeight > width // on its side an iPhone hides the status bar
  const top = above + inset.top + (navigator.standalone && upright ? CLEAR : 0)
  const end = above + innerHeight
  const bottom = upright ? end - inset.bottom - HEM : end // of the cloth
  const cardsEnd = upright ? bottom : end - inset.bottom - MARGIN
  return { phone, width, above, height: end + below, top, bottom, cardsEnd, hem: upright, ...cardSize(width, cardsEnd - top - TOP) }
}
