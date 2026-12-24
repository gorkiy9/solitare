import test from 'node:test'
import assert from 'node:assert/strict'
import { cardSize, fanOut, FAN_DOWN, FAN_UP } from '../src/phone.js'

const sum = (list) => list.reduce((a, b) => a + b, 0)
const column = (down, up) => [...Array(down).fill(false), ...Array(up).fill(true)]

test('upright phones fill the width, low ones fit two rows and a fan into the height', () => {
  const upright = cardSize(402, 640)
  assert.ok(Math.abs(7 * upright.unit + 6 * upright.gap + 8 - 402) < 1e-6)
  for (const [width, tall] of [[874, 330], [667, 280], [568, 230], [956, 360]]) {
    const { unit, gap, rowGap } = cardSize(width, tall)
    assert.ok(2 * 1.4286 * unit + rowGap + 1.9 * unit < tall)
    assert.ok(7 * unit + 6 * gap < width)
  }
})

test('a column that fits is not closed up', () => {
  assert.deepEqual(fanOut(column(1, 2), 0.5, 0.2, 5), [0, 0.2, 0.5])
})

test('every column fits its room, whatever lies in it', () => {
  for (const room of [0.3, 1, 2, 4])
    for (let down = 0; down <= 6; down++)
      for (let up = 1; up <= 13; up++) {
        const gaps = fanOut(column(down, up), FAN_UP, FAN_DOWN, room)
        assert.ok(sum(gaps) <= room + 1e-9, `${down}+${up} in ${room}`)
        assert.ok(gaps.slice(1).every((g) => g > 0))
      }
})

test('face-down cards close up before the open ones', () => {
  const gaps = fanOut(column(6, 2), 0.5, 0.2, 1.2)
  assert.ok(Math.abs(gaps.at(-1) - 0.5) < 1e-9)
  assert.ok(gaps[1] < 0.2)
})
