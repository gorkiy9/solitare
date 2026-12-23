import { rankOf, shuffle } from './game.js'

/** Position of the first card that makes a third equal rank in a row, or -1. */
export const thirdInRow = (deck) =>
  deck.findIndex((id, i) => i > 1 && rankOf(id) === rankOf(deck[i - 1]) && rankOf(id) === rankOf(deck[i - 2]))

/**
 * A plain random shuffle with one rule, for the whole deck only: no more than two
 * equal ranks in a row. A third one trades places with a random card.
 */
export function shuffledDeck(random = Math.random) {
  const deck = shuffle(random)
  for (let i = thirdInRow(deck); i >= 0; i = thirdInRow(deck)) {
    const j = Math.floor(random() * 52)
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  return deck
}
