// Everything measured on the phone mock-up: a screen 402 wide, cards 370 / 7 wide.
// Gaps stay the same on every phone, the card takes the rest of the width and
// whatever belongs to the card (how far it is covered, its face) scales with it.
export const SIDE = 4, TOP = 8, GAP_X = 4
export const CARD = (402 - 2 * SIDE - 6 * GAP_X) / 7
export const ROW_GAP = 23 / CARD // between the top row and the columns, in card widths
export const FAN_UP = 28 / CARD
export const FAN_DOWN = 12 / CARD
export const HEM = 24 // the cloth ends this far above the address bar, wood goes on below

export const isPhone = () => innerWidth <= 600 && innerHeight > innerWidth
export const cardWidth = (width) => (width - 2 * SIDE - 6 * GAP_X) / 7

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
  const width = innerWidth, phone = isPhone()
  if (!phone) return { phone, width, height: innerHeight, above: 0, top: 0, bottom: innerHeight }
  const inset = insets(), bars = underBars()
  const above = bars ? UNDER_TOP : 0, below = bars ? UNDER_BOTTOM : 0
  return {
    phone, width, above,
    height: above + innerHeight + below,
    top: above + inset.top + (navigator.standalone ? CLEAR : 0),
    bottom: above + innerHeight - inset.bottom - HEM,
  }
}
