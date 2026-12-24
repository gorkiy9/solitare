// Klondike rules. No rendering, no scoring.
// Card id 0..51: suit = floor(id / 13) in SUITS order, rank = 1 (ace) .. 13 (king).
export const SUITS = ['spade', 'heart', 'club', 'diamond']
export const suitOf = (id) => Math.floor(id / 13)
export const rankOf = (id) => (id % 13) + 1
export const isRed = (id) => suitOf(id) % 2 === 1

const last = (a) => a[a.length - 1]

/** Fisher–Yates: every order of the deck is equally likely. */
export function shuffle(random = Math.random) {
  const deck = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}

export class Game {
  constructor(deck = shuffle()) {
    this.deal(deck)
  }

  deal(order = shuffle()) {
    const deck = [...order]
    this.faceUp = new Set()
    this.waste = []
    this.foundations = [[], [], [], []]
    // row by row from the top of the deck, as by hand
    this.tableau = Array.from({ length: 7 }, () => [])
    for (let row = 0; row < 7; row++)
      for (let column = row; column < 7; column++) this.tableau[column].push(deck.pop())
    for (const pile of this.tableau) this.faceUp.add(last(pile))
    this.stock = deck
    this.lastMove = null // { id, from: index in piles, revealed }, can be taken back
  }

  /** Turn one card over, or put the waste back when the stock is empty. */
  draw() {
    if (this.stock.length) {
      const id = this.stock.pop()
      this.faceUp.add(id)
      this.waste.push(id)
      this.lastMove = { id, from: 0, revealed: null }
      return 'draw'
    }
    if (!this.waste.length) return null
    this.stock = this.waste.reverse()
    this.waste = []
    this.lastMove = null
    for (const id of this.stock) this.faceUp.delete(id)
    return 'recycle'
  }

  get piles() {
    return [this.stock, this.waste, ...this.foundations, ...this.tableau]
  }

  pileOf(id) {
    return this.piles.find((p) => p.includes(id))
  }

  /** The cards that lift together when `id` is grabbed, or [] if it can't be. */
  grab(id) {
    const pile = this.pileOf(id)
    if (pile === this.stock || !this.faceUp.has(id)) return []
    const run = pile.slice(pile.indexOf(id))
    return run.length > 1 && !this.tableau.includes(pile) ? [] : run
  }

  canDrop(id, target) {
    return this.fits(id, target) || this.isReturn(id, target)
  }

  /** The card moved last may always go back to where it came from. */
  isReturn(id, target) {
    return this.lastMove?.id === id && this.piles[this.lastMove.from] === target
  }

  /** The ordinary rules. */
  fits(id, target) {
    const run = this.grab(id)
    if (!run.length || target.includes(id)) return false
    const top = last(target)
    if (this.foundations.includes(target)) {
      if (run.length > 1) return false
      return target.length
        ? suitOf(top) === suitOf(id) && rankOf(id) === rankOf(top) + 1
        : rankOf(id) === 1
    }
    if (!this.tableau.includes(target)) return false
    return target.length
      ? isRed(top) !== isRed(id) && rankOf(id) === rankOf(top) - 1
      : rankOf(id) === 13
  }

  /** Returns the moved cards plus the card this uncovered or covered again, or null if illegal. */
  move(id, target) {
    const fits = this.fits(id, target)
    if (!fits && !this.isReturn(id, target)) return null
    const source = this.pileOf(id)
    const moved = source.splice(source.indexOf(id))
    target.push(...moved)
    if (!fits) {
      // taken back: everything is as it was before that move
      const hidden = this.lastMove.revealed
      if (hidden !== null) this.faceUp.delete(hidden)
      if (target === this.stock) this.faceUp.delete(id)
      this.lastMove = null
      return { moved, revealed: null, hidden }
    }
    let revealed = null
    if (this.tableau.includes(source) && source.length && !this.faceUp.has(last(source))) {
      revealed = last(source)
      this.faceUp.add(revealed)
    }
    this.lastMove = { id, from: this.piles.indexOf(source), revealed }
    return { moved, revealed, hidden: null }
  }

  /** Where a double click sends a card: foundation first, then a column. */
  autoTarget(id) {
    if (this.foundations.some((f) => f.includes(id))) return null
    const columns = [...this.tableau].sort((a, b) => !a.length - !b.length)
    return [...this.foundations, ...columns].find((t) => this.fits(id, t)) ?? null
  }

  /** Nothing is left to find out: every card lies open in the columns or on the foundations. */
  get solved() {
    return !this.stock.length && !this.waste.length && this.tableau.flat().every((id) => this.faceUp.has(id))
  }

  /** The lowest card that can go to a foundation, so all four grow evenly; null if there is none. */
  nextHome() {
    const ends = this.tableau.filter((t) => t.length).map(last).sort((a, b) => rankOf(a) - rankOf(b))
    for (const id of ends) {
      const target = this.foundations.find((f) => this.fits(id, f))
      if (target) return { id, target }
    }
    return null
  }

  get won() {
    return this.foundations.every((f) => f.length === 13)
  }
}
