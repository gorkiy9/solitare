const KEY = 'solitaire-game'

export const pack = ({ stock, waste, foundations, tableau, faceUp, lastMove }) =>
  JSON.stringify({ stock, waste, foundations, tableau, faceUp: [...faceUp], lastMove })

/** Puts a saved position into the game. False, with the game untouched, if it isn't a whole deck. */
export function unpack(game, text) {
  let s
  try {
    s = JSON.parse(text)
  } catch {
    return false
  }
  const piles = (list, count) => Array.isArray(list) && list.length === count && list.every(Array.isArray)
  if (!s || !piles([s.stock, s.waste, s.faceUp], 3) || !piles(s.foundations, 4) || !piles(s.tableau, 7)) return false
  const isCard = (id) => Number.isInteger(id) && id >= 0 && id < 52
  const all = [s.stock, s.waste, ...s.foundations, ...s.tableau].flat()
  if (all.length !== 52 || !all.every(isCard) || new Set(all).size !== 52 || !s.faceUp.every(isCard)) return false
  const { stock, waste, foundations, tableau } = s
  Object.assign(game, { stock, waste, foundations, tableau, faceUp: new Set(s.faceUp), lastMove: null })
  // without a sound last move the game goes on, there is just nothing to take back
  const m = s.lastMove
  if (m && isCard(m.id) && Number.isInteger(m.from) && game.piles[m.from] && (m.revealed === null || isCard(m.revealed)))
    game.lastMove = { id: m.id, from: m.from, revealed: m.revealed }
  return true
}

export function saveGame(game) {
  try {
    localStorage.setItem(KEY, pack(game))
  } catch {
    // storage is blocked or full: the game simply isn't remembered
  }
}

export function loadGame(game) {
  try {
    return unpack(game, localStorage.getItem(KEY))
  } catch {
    return false
  }
}
