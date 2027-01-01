import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_BRAND,
  normalizeBrand,
  splitBrandName,
  validateBrandSettings,
} from './brand.js'

test('splits single and multi-word brand names for two-tone wordmark', () => {
  assert.deepEqual(splitBrandName('The Royal Fitness Manager'), { primary: 'THE ROYAL FITNESS', accent: ' MANAGER' })
  assert.deepEqual(splitBrandName('Kumbakonam Iron Club'), { primary: 'KUMBAKONAM IRON', accent: ' CLUB' })
  assert.deepEqual(splitBrandName('Ironworks'), { primary: 'IRONWORKS', accent: '' })
})

test('normalizes missing settings cleanly to default brand', () => {
  assert.deepEqual(normalizeBrand(null), DEFAULT_BRAND)
  const custom = normalizeBrand({
    gym_name: 'Iron Club',
    gym_tagline: 'No excuses',
    gym_phone: '+91 98765 43210',
    gym_email: 'owner@ironclub.in',
    gym_capacity: 65,
  }, 'https://example.com/logo.png')
  assert.equal(custom.name, 'Iron Club')
  assert.equal(custom.capacity, 65)
  assert.equal(custom.logoUrl, 'https://example.com/logo.png')
})

test('validates brand settings safely', () => {
  assert.equal(validateBrandSettings({
    name: 'Iron Club Kumbakonam',
    tagline: 'Stronger daily',
    email: 'owner@ironclub.in',
    phone: '+91 98765 43210',
    capacity: 50,
    publicBaseUrl: 'https://ironclub.in',
  }), null)
  assert.match(validateBrandSettings({ name: 'A', capacity: 40 }), /Gym name/)
  assert.match(validateBrandSettings({ name: 'Iron', email: 'not-an-email', capacity: 40 }), /email/)
  assert.match(validateBrandSettings({ name: 'Iron', capacity: 0 }), /capacity/)
  assert.match(validateBrandSettings({ name: 'Iron', capacity: 40, publicBaseUrl: 'ftp://bad' }), /https:/)
})
