import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatAttendanceTime,
  formatDurationMinutes,
  getAttendanceDurationMinutes,
  getAttendancePunchStatus,
  isMembershipEligibleForAttendance,
} from './attendance.js'

test('attendance is eligible on membership start and end dates only', () => {
  const member = {
    membership_start_date: '2026-12-01',
    membership_end_date: '2026-12-31',
  }

  assert.equal(isMembershipEligibleForAttendance(member, '2026-11-30'), false)
  assert.equal(isMembershipEligibleForAttendance(member, '2026-12-01'), true)
  assert.equal(isMembershipEligibleForAttendance(member, '2026-12-31'), true)
  assert.equal(isMembershipEligibleForAttendance(member, '2027-01-01'), false)
})

test('formats attendance timestamps in India Standard Time', () => {
  assert.equal(formatAttendanceTime('2026-12-29T00:45:00.000Z'), '6:15 AM')
  assert.equal(formatAttendanceTime(null), '—')
})

test('calculates and formats elapsed attendance duration', () => {
  assert.equal(
    getAttendanceDurationMinutes('2026-12-29T00:45:00.000Z', '2026-12-29T02:10:00.000Z'),
    85,
  )
  assert.equal(
    formatDurationMinutes(getAttendanceDurationMinutes(
      '2026-12-29T00:45:00.000Z',
      '2026-12-29T02:10:00.000Z',
    )),
    '1 hr 25 mins',
  )
  assert.equal(formatDurationMinutes(45), '45 mins')
  assert.equal(formatDurationMinutes(null), '—')
})

test('identifies punched-in and punched-out attendance records', () => {
  assert.equal(getAttendancePunchStatus({ check_in_at: null, check_out_at: null }), null)
  assert.equal(getAttendancePunchStatus({ check_in_at: '2026-12-29T00:45:00Z' }), 'punched-in')
  assert.equal(getAttendancePunchStatus({
    check_in_at: '2026-12-29T00:45:00Z',
    check_out_at: '2026-12-29T02:10:00Z',
  }), 'punched-out')
})
