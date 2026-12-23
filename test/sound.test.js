import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { FILES, pickTake } from '../src/sound.js'
import { DEFAULTS, sanitize } from '../src/sound-settings.js'

test('every take has its file', () => {
  for (const file of Object.values(FILES).flat())
    assert.ok(existsSync(new URL(`../public/sounds/${file}`, import.meta.url)), file)
})

test('takes are random, all used, never twice in a row', () => {
  const seen = new Set()
  let previous
  for (let i = 0; i < 500; i++) {
    const take = pickTake(previous, 6)
    assert.notEqual(take, previous)
    assert.ok(take >= 0 && take < 6)
    seen.add((previous = take))
  }
  assert.equal(seen.size, 6)
  assert.equal(pickTake(0, 1), 0)
})

test('saved settings are repaired, never trusted', () => {
  assert.deepEqual(sanitize(null), DEFAULTS)
  assert.deepEqual(sanitize('junk'), DEFAULTS)
  const s = sanitize({ master: 99, slide: { tone: NaN, volume: -5, pitch: 1.2 }, place: { volume: 1 } })
  assert.equal(s.master, 1)
  assert.deepEqual(s.slide, { ...DEFAULTS.slide, volume: 0, pitch: 1.2 })
  assert.ok(!('place' in s))
})
