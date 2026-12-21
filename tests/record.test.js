import { expect, test } from 'bun:test'
import { isThin } from '../record.js'

test('a recorded reply counts as empty only when it holds no data', () => {
  expect(isThin({ data: [] })).toBe(true)
  expect(isThin({ message: {} })).toBe(true)
  expect(isThin({ data: { balance: 0, currency: 'INR', expiring: [] } })).toBe(true)
  expect(isThin({ data: { amount: 2846.75, currency: 'INR', blockers: [] } })).toBe(false)
  expect(isThin({ data: [{ name: 'card-1' }] })).toBe(false)
})
