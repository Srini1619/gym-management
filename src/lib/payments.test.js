import assert from 'node:assert/strict'
import test from 'node:test'
import { paymentAmountError } from './payments.js'

test('payment amount validation accepts partial and exact-balance payments', () => {
  assert.equal(paymentAmountError('25.50', 100), '')
  assert.equal(paymentAmountError('100.00', 100), '')
})

test('payment amount validation rejects invalid and over-balance values', () => {
  assert.match(paymentAmountError('', 100), /greater than zero/)
  assert.match(paymentAmountError('-1', 100), /greater than zero/)
  assert.match(paymentAmountError('100.01', 100), /cannot exceed/)
  assert.match(paymentAmountError('1', 0), /no outstanding balance/)
})
