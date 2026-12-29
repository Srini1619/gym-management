import test from 'node:test'
import assert from 'node:assert/strict'
import { validateInquiry } from './inquiries.js'

const plans = [{ name: 'Monthly' }, { name: '1 Year' }]
const validContact = {
  full_name: 'Riya Singh',
  phone_number: '+91 98765 43210',
  email: 'riya@example.com',
  message: 'I would like to know more about the gym.',
}

test('registration inquiries require a valid contact and current plan', () => {
  assert.equal(
    validateInquiry({ ...validContact, preferred_plan: 'Monthly' }, 'registration', plans),
    null,
  )
  assert.match(
    validateInquiry({ ...validContact, preferred_plan: 'Legacy Plan' }, 'registration', plans),
    /current membership plan/,
  )
})

test('contact inquiries reject invalid email, phone, and empty messages', () => {
  assert.match(
    validateInquiry({ ...validContact, email: 'not-an-email' }, 'contact'),
    /valid email/,
  )
  assert.match(
    validateInquiry({ ...validContact, phone_number: '12' }, 'contact'),
    /phone number/,
  )
  assert.match(
    validateInquiry({ ...validContact, message: '   ' }, 'contact'),
    /message/,
  )
})

test('inquiry fields enforce database length limits before submission', () => {
  assert.match(
    validateInquiry({ ...validContact, full_name: 'A'.repeat(121) }, 'contact'),
    /name between 2 and 120/,
  )
  assert.match(
    validateInquiry({ ...validContact, message: 'x'.repeat(2001) }, 'contact'),
    /message of up to 2,000/,
  )
})
