import assert from 'node:assert/strict'
import test from 'node:test'
import {
  mapMemberImportHeaders,
  parseImportDate,
  validateMemberImportRows,
} from './memberImport.js'

const plans = [{ name: 'Monthly' }, { name: '6 Months' }]

function row(rowNumber, overrides = {}) {
  return {
    rowNumber,
    values: {
      roll_number: `EXT-${rowNumber}`,
      full_name: `Member ${rowNumber}`,
      phone_number: `98765000${String(rowNumber).padStart(2, '0')}`,
      join_date: '2026-01-10',
      membership_plan: 'Monthly',
      membership_start_date: '2026-01-10',
      membership_end_date: '2026-02-10',
      membership_fees: '1200.50',
      ...overrides,
    },
  }
}

test('member import header mapping accepts exported member columns', () => {
  const result = mapMemberImportHeaders([
    'Roll Number',
    'Member Name',
    'Phone Number',
    'Join Date',
    'Membership Plan',
    'Start Date',
    'End Date',
    'Fees',
  ])

  assert.deepEqual(result.errors, [])
  assert.equal(result.columns.get('roll_number'), 0)
  assert.equal(result.columns.get('membership_end_date'), 6)
})

test('member import parses ISO, Indian, and Excel serial dates', () => {
  assert.equal(parseImportDate('2026-02-03'), '2026-02-03')
  assert.equal(parseImportDate('03/02/2026'), '2026-02-03')
  assert.equal(parseImportDate(46_360), '2026-12-04')
  assert.equal(parseImportDate('2026-02-30'), '')
})

test('member import validates required values and normalizes configured plan names', () => {
  const result = validateMemberImportRows(
    [row(2, { roll_number: 100, membership_plan: 'monthly', membership_fees: '₹1,200.50' })],
    plans,
  )

  assert.deepEqual(result.errors, [])
  assert.equal(result.members[0].sourceRollNumber, '100')
  assert.equal(result.members[0].membership_plan, 'Monthly')
  assert.equal(result.members[0].membership_fees, 1200.5)
  assert.equal(result.members[0].payment_status, 'pending')
})

test('member import rejects duplicate source roll numbers and invalid membership data', () => {
  const result = validateMemberImportRows(
    [
      row(2),
      row(3, {
        roll_number: 'EXT-2',
        membership_plan: 'Annual',
        membership_start_date: '2026-02-20',
        membership_end_date: '2026-02-01',
        membership_fees: 'not a price',
      }),
    ],
    plans,
  )

  assert.equal(result.members.length, 1)
  assert.deepEqual(result.errors[0], {
    rowNumber: 3,
    messages: [
      'Roll Number duplicates row 2.',
      'Membership Plan must match a plan configured in Supabase.',
      'End Date cannot be before Start Date.',
      'Fees must be a valid amount with no more than two decimal places.',
    ],
  })
})

test('member import rejects duplicate member identities within one workbook', () => {
  const result = validateMemberImportRows(
    [
      row(2),
      row(3, {
        roll_number: 'EXT-3',
        full_name: 'Member 2',
        phone_number: '9876500002',
      }),
    ],
    plans,
  )

  assert.equal(result.members.length, 1)
  assert.deepEqual(result.errors, [{
    rowNumber: 3,
    messages: ['Member details duplicate row 2.'],
  }])
})
