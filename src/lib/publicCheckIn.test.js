import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePublicCheckInIdentifier } from './publicCheckIn.js'

test('accepts numeric and legacy roll numbers plus a registered phone number', () => {
  assert.equal(validatePublicCheckInIdentifier('100'), null)
  assert.equal(validatePublicCheckInIdentifier('GYM-00001'), null)
  assert.equal(validatePublicCheckInIdentifier('+91 98765 43210'), null)
  assert.equal(validatePublicCheckInIdentifier('9876543210'), null)
})

test('rejects malformed, short, and oversized check-in identifiers', () => {
  assert.match(validatePublicCheckInIdentifier(''), /roll number or registered phone/)
  assert.match(validatePublicCheckInIdentifier('99'), /roll number or registered phone/)
  assert.match(validatePublicCheckInIdentifier('member@example.com'), /numeric roll number/)
  assert.match(validatePublicCheckInIdentifier('1'.repeat(81)), /roll number or registered phone/)
})
