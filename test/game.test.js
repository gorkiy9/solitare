import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, shuffle } from '../src/game.js'

const S = 0, H = 13, C = 26, D = 39 // offset + rank - 1
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
const empty = () => {
  const g = new Game()
  Object.assign(g, { stock: [], waste: [], foundations: [[], [], [], []], tableau: Array.from({ length: 7 }, () => []), faceUp: new Set(Array(52).keys()) })
  return g
}
const intact = (g) => assert.deepEqual(g.piles.flat().sort((a, b) => a - b), [...Array(52).keys()])

test('deal: 1..7 columns, one face up each, 24 in stock', () => {
  const g = new Game()
  assert.deepEqual(g.tableau.map((t) => t.length), [1, 2, 3, 4, 5, 6, 7])
  assert.equal(g.stock.length, 24)
  assert.equal(g.faceUp.size, 7)
  intact(g)
})

test('stock cycles back in the same order', () => {
  const g = new Game()
  const before = [...g.stock]
  for (let i = 0; i < 24; i++) assert.equal(g.draw(), 'draw')
  assert.equal(g.draw(), 'recycle')
  assert.deepEqual(g.stock, before)
  assert.equal(g.faceUp.size, 7)
})

test('tableau: alternating colours, descending, king on empty', () => {
  const g = empty()
  g.tableau[0] = [S + 7]; g.tableau[1] = [H + 6]; g.tableau[2] = [C + 6]; g.tableau[3] = [D + 12]
  assert.ok(g.canDrop(H + 6, g.tableau[0]))
  assert.ok(!g.canDrop(C + 6, g.tableau[0]))
  assert.ok(!g.canDrop(S + 7, g.tableau[1]))
  assert.ok(!g.canDrop(S + 7, g.tableau[5]))
  assert.ok(g.canDrop(D + 12, g.tableau[5]))
})

test('foundation: ace first, same suit, no runs', () => {
  const g = empty()
  g.tableau[0] = [H]; g.tableau[1] = [H + 1, S]; g.tableau[2] = [D + 1]
  assert.ok(!g.canDrop(D + 1, g.foundations[0]))
  g.move(H, g.foundations[0])
  assert.ok(!g.canDrop(D + 1, g.foundations[0]))
  assert.ok(!g.canDrop(H + 1, g.foundations[0]))
  g.move(S, g.foundations[1])
  assert.ok(g.move(H + 1, g.foundations[0]))
})

test('moving a run reveals the card below', () => {
  const g = empty()
  g.tableau[0] = [D, S + 5, H + 4]; g.tableau[1] = [H + 6]; g.faceUp.delete(D)
  const r = g.move(S + 5, g.tableau[1])
  assert.deepEqual(r, { moved: [S + 5, H + 4], revealed: D, hidden: null })
  assert.ok(g.faceUp.has(D))
})

test('random play never loses a card, and some games are won', () => {
  let wins = 0
  for (let s = 1; s <= 200; s++) {
    const g = new Game(shuffle(seeded(s * 7919)))
    for (let idle = 0; idle < 60 && !g.won; ) {
      let moved = false
      for (const p of [...g.tableau, g.waste]) {
        const run = p.filter((id) => g.faceUp.has(id))
        const id = p === g.waste ? p.at(-1) : run[0]
        const tries = [[p.at(-1), g.foundations], [id, g.tableau.filter((t) => t.length || p === g.waste || run.length < p.length)]]
        for (const [c, ts] of tries) {
          const t = c !== undefined && ts.find((t) => g.fits(c, t))
          if (t) { g.move(c, t); moved = true; break }
        }
      }
      if (moved) idle = 0
      else { g.draw(); idle++ }
    }
    intact(g)
    wins += g.won
  }
  assert.ok(wins > 0)
})

test('an open table sorts itself out to a win, and only an open one', () => {
  const game = new Game()
  assert.equal(game.solved, false)
  // four full runs of alternating colours: K♠ Q♥ J♠ …, K♥ Q♠ J♥ …, and the same in ♣ ♦
  const run = (a, b) => Array.from({ length: 13 }, (_, i) => (i % 2 ? b : a) * 13 + 12 - i)
  Object.assign(game, {
    stock: [], waste: [], foundations: [[], [], [], []],
    tableau: [run(0, 1), run(1, 0), run(2, 3), run(3, 2), [], [], []],
    faceUp: new Set(Array.from({ length: 52 }, (_, id) => id)),
  })
  assert.equal(game.solved, true)
  game.faceUp.delete(12)
  assert.equal(game.solved, false)
  game.faceUp.add(12)
  game.waste.push(game.tableau[0].pop())
  assert.equal(game.solved, false)
  game.tableau[0].push(game.waste.pop())
  for (let i = 0; i < 52; i++) {
    const { id, target } = game.nextHome()
    assert.ok(game.move(id, target))
  }
  assert.equal(game.won, true)
  assert.equal(game.nextHome(), null)
})
