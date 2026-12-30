import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeWhatsAppApiPhone,
  normalizeWhatsAppPhone,
  validatePublicBaseUrl,
  validateSelfRegistration,
} from './selfRegistration.js'

const plans = [{ name: 'Monthly' }]
const validForm = {
  full_name: 'Asha Rao',
  phone_number: '+91 98765 43210',
  email: '',
  emergency_contact: '',
  preferred_plan: 'Monthly',
  preferred_start_date: '2027-01-10',
  message: '',
  whatsapp_consent: true,
}

test('normalizes country-coded and local Indian numbers and rejects invalid numbers', () => {
  assert.equal(normalizeWhatsAppPhone('+91 (98765) 43210'), '+919876543210')
  assert.equal(normalizeWhatsAppPhone('9876543210'), '+919876543210')
  assert.equal(normalizeWhatsAppPhone('919876543210'), null)
  assert.equal(normalizeWhatsAppPhone('+91 123'), null)
  assert.equal(normalizeWhatsAppPhone('call-me-12345678'), null)
})

test('formats WhatsApp API phone numbers as digits with India prefix for local numbers', () => {
  assert.equal(normalizeWhatsAppApiPhone('9876543210'), '919876543210')
  assert.equal(normalizeWhatsAppApiPhone('+91 (98765) 43210'), '919876543210')
  assert.equal(normalizeWhatsAppApiPhone('+1 (415) 555-2671'), '14155552671')
})

test('self-registration validates plan, start date, and optional email', () => {
  assert.equal(validateSelfRegistration(validForm, plans), null)
  assert.equal(validateSelfRegistration({ ...validForm, phone_number: '9876543210' }, plans), null)
  assert.match(validateSelfRegistration({ ...validForm, email: 'not-an-email' }, plans), /valid email/)
  assert.match(validateSelfRegistration({ ...validForm, preferred_plan: 'Unknown' }, plans), /current membership plan/)
  assert.match(validateSelfRegistration({ ...validForm, preferred_start_date: '' }, plans), /start date/)
})

test('QR destination accepts secure site origins and local development only', () => {
  assert.equal(validatePublicBaseUrl('https://gym.example.com'), null)
  assert.equal(validatePublicBaseUrl('http://127.0.0.1:5173'), null)
  assert.match(validatePublicBaseUrl('http://gym.example.com'), /HTTPS/)
  assert.match(validatePublicBaseUrl('https://gym.example.com/join'), /page path/)
})
