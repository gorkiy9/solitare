import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, rankOf } from '../src/game.js'
import { shuffledDeck, thirdInRow } from '../src/deal.js'

test('three equal ranks in a row are noticed, two are fine', () => {
  assert.equal(thirdInRow([5, 0, 13, 26]), 3)
  assert.equal(thirdInRow([0, 13, 5, 26, 39]), -1)
})

test('the deck is whole and never has three equal ranks in a row', () => {
  for (let i = 0; i < 20000; i++) {
    const ranks = shuffledDeck()
    assert.equal(new Set(ranks).size, 52)
    const r = ranks.map(rankOf)
    assert.ok(!r.some((v, k) => k > 1 && v === r[k - 1] && v === r[k - 2]))
  }
})

test('the whole order is fixed at the start: drawing only reveals it, every time round', () => {
  for (let i = 0; i < 2000; i++) {
    const deck = shuffledDeck()
    const game = new Game(deck)
    const planned = deck.slice(0, 24).reverse()
    for (let round = 0; round < 2; round++) {
      const drawn = Array.from({ length: 24 }, () => (game.draw(), game.waste.at(-1)))
      assert.deepEqual(drawn, planned)
      assert.equal(thirdInRow(drawn), -1)
      game.draw() // turn the waste back over
    }
  }
})
