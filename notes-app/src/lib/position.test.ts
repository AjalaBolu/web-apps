/// <reference types="node" />
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { positionBetween } from './position.ts'

test('insert at the start, including an empty list', () => {
  assert.equal(positionBetween(null, null), 1024)
  assert.equal(positionBetween(null, 100), -924)
})
test('append after the last note', () => assert.equal(positionBetween(100, null), 1124))
test('insert at the midpoint', () => assert.equal(positionBetween(20, 30), 25))
test('signal when floating point has no room left', () => {
  assert.equal(positionBetween(1, 1 + Number.EPSILON), null)
  assert.equal(positionBetween(4, 4), null)
})
