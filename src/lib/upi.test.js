import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildUpiPaymentUri,
  validateRazorpaySettings,
  validateUpiSettings,
  validateUpiTransactionId,
} from './upi.js'

test('validates UPI settings as a complete, optional pair', () => {
  assert.equal(validateUpiSettings('', ''), null)
  assert.equal(validateUpiSettings('gym@okaxis', 'GYM Management'), null)
  assert.match(validateUpiSettings('gym@okaxis', ''), /both the UPI ID and payee name/)
  assert.match(validateUpiSettings('not-a-vpa', 'GYM Management'), /valid UPI ID/)
})

test('validates Razorpay key ID settings safely', () => {
  assert.equal(validateRazorpaySettings(false, ''), null)
  assert.equal(validateRazorpaySettings(true, 'rzp_test_ABC123xyz'), null)
  assert.equal(validateRazorpaySettings(true, 'rzp_live_ABC123xyz'), null)
  assert.match(validateRazorpaySettings(true, ''), /Razorpay Key ID/)
  assert.match(validateRazorpaySettings(true, 'bad_key'), /valid Razorpay Key ID/)
})

test('requires a 12-digit UPI transaction ID', () => {
  assert.equal(validateUpiTransactionId('123456789012'), null)
  assert.match(validateUpiTransactionId('1234'), /12-digit/)
  assert.match(validateUpiTransactionId('12345678901A'), /12-digit/)
})

test('builds an encoded UPI payment URI with the exact amount and optional note', () => {
  assert.equal(
    buildUpiPaymentUri('gym@okaxis', 'GYM Management', 1200),
    'upi://pay?pa=gym@okaxis&pn=GYM%20Management&am=1200.00&cu=INR&tn=Gym%20Membership',
  )
  assert.equal(
    buildUpiPaymentUri('gym@okaxis', 'Iron Club', 500, 'Roll #100'),
    'upi://pay?pa=gym@okaxis&pn=Iron%20Club&am=500.00&cu=INR&tn=Roll%20%23100',
  )
  assert.throws(() => buildUpiPaymentUri('gym@okaxis', 'GYM Management', 0), /payable price/)
})
