import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { pack, unpack } from '../src/save.js'

test('a position survives saving, face-up cards and pile order included', () => {
  const a = new Game()
  for (let i = 0; i < 9; i++) a.draw()
  const b = new Game()
  assert.ok(unpack(b, pack(a)))
  assert.equal(pack(b), pack(a))
  a.draw(); b.draw()
  assert.deepEqual(b.waste, a.waste)
})

test('a broken save is ignored', () => {
  const g = new Game()
  const before = pack(g)
  const twice = JSON.parse(before)
  twice.stock[0] = twice.stock[1]
  for (const bad of [null, '', '{', 'null', '{}', '[]', JSON.stringify(twice)]) assert.equal(unpack(g, bad), false)
  assert.equal(pack(g), before)
})
