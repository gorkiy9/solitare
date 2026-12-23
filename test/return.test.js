import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { pack, unpack } from '../src/save.js'

const place = (g) => JSON.stringify([g.stock, g.waste, g.foundations, g.tableau, [...g.faceUp].sort((a, b) => a - b)])

test('any last move can be taken back once, by moving the card to its old pile', () => {
  let returned = 0, hidden = 0
  for (let n = 0; n < 300; n++) {
    let g = new Game()
    for (let step = 0; step < 60; step++) {
      const heads = [g.waste, ...g.foundations, ...g.tableau].flatMap((p) => p.filter((id) => g.grab(id).length))
      const moves = heads.flatMap((id) => g.piles.filter((p) => g.fits(id, p)).map((p) => [id, p]))
      const before = place(g)
      if (moves.length && Math.random() < 0.6) {
        const [id, target] = moves[Math.floor(Math.random() * moves.length)]
        g.move(id, target)
      } else if (g.draw() !== 'draw') { assert.equal(g.lastMove, null); continue }
      const { id, from } = g.lastMove
      if (Math.random() < 0.5) { // also after a page reload
        const h = new Game()
        assert.ok(unpack(h, pack(g)))
        g = h
      }
      if (g.fits(id, g.piles[from]) || Math.random() < 0.4) continue
      const result = g.move(id, g.piles[from])
      assert.ok(result)
      if (result.hidden !== null) hidden++
      assert.equal(place(g), before)
      assert.equal(g.lastMove, null)
      returned++
    }
  }
  assert.ok(returned > 500 && hidden > 50)
})

test('only the last card, and a double click never sends it back', () => {
  const g = new Game()
  g.draw()
  const first = g.waste.at(-1)
  assert.ok(g.canDrop(first, g.stock))
  assert.notEqual(g.autoTarget(first), g.stock)
  g.draw()
  assert.ok(!g.canDrop(first, g.stock))
  assert.ok(g.canDrop(g.waste.at(-1), g.stock))
})
