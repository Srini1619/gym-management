import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, addMonths, getMembershipStatus, MEMBERSHIP_PLANS } from './membership.js'

test('membership plans use the expected durations', () => {
  assert.deepEqual(
    MEMBERSHIP_PLANS.map(({ name, months }) => [name, months]),
    [['Monthly', 1], ['3 Months', 3], ['6 Months', 6], ['1 Year', 12]],
  )
})

test('adding months clamps to the last valid calendar day', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29')
  assert.equal(addMonths('2026-03-31', 1), '2026-04-30')
  assert.equal(addMonths('2026-01-01', 0), '')
})

test('adding days crosses month and year boundaries correctly', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-01-01', -1), '2025-12-31')
  assert.equal(addDays('', 1), '')
})

test('membership status changes at the expiry boundaries', () => {
  const today = '2026-12-29'
  const status = (start, end) =>
    getMembershipStatus(
      { membership_start_date: start, membership_end_date: end },
      today,
    )

  assert.equal(status('2026-01-01', '2027-01-06'), 'active')
  assert.equal(status('2026-01-01', '2027-01-05'), 'expiring-soon')
  assert.equal(status('2026-01-01', today), 'expiring-soon')
  assert.equal(status('2026-01-01', '2026-12-28'), 'expired')
  assert.equal(status('2026-12-30', '2027-01-30'), 'upcoming')
})
