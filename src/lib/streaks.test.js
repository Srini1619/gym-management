import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateAttendanceStats, getCrowdLevel, getMemberRank, getStreakBadge } from './streaks.js'

test('calculates current, longest streaks, monthly visits, and gym points', () => {
  const stats = calculateAttendanceStats(
    [
      { attendance_date: '2026-12-20', status: 'present' },
      { attendance_date: '2026-12-21', status: 'present' },
      { attendance_date: '2026-12-22', status: 'present' },
      { attendance_date: '2026-12-23', status: 'present' },
      { attendance_date: '2026-12-24', status: 'present' },
      { attendance_date: '2026-12-25', status: 'absent' },
      { attendance_date: '2026-12-28', status: 'present' },
      { attendance_date: '2026-12-29', status: 'present' },
      { attendance_date: '2026-12-30', status: 'present' },
    ],
    '2026-12-30',
  )
  assert.equal(stats.currentStreak, 3)
  assert.equal(stats.longestStreak, 5)
  assert.equal(stats.visits30d, 8)
  assert.equal(stats.visitsThisMonth, 8)
  assert.equal(stats.points, 80)
  assert.equal(stats.rank.label, 'Rookie')
  assert.equal(stats.badge.label, 'Rising')
})

test('awards streak bonus points and upgrades member rank', () => {
  const days = Array.from({ length: 10 }, (_, idx) => ({
    attendance_date: `2026-12-${String(idx + 1).padStart(2, '0')}`,
    status: 'present',
  }))
  const stats = calculateAttendanceStats(days, '2026-12-30')
  assert.equal(stats.longestStreak, 10)
  assert.equal(stats.points, 150) // 10*10 + 50 bonus
  assert.equal(stats.rank.label, 'Regular')
  assert.equal(getMemberRank(700).label, 'Iron Beast')
})

test('resets current streak when last visit was older than yesterday', () => {
  const stats = calculateAttendanceStats(
    [{ attendance_date: '2026-12-27', status: 'present' }],
    '2026-12-30',
  )
  assert.equal(stats.currentStreak, 0)
  assert.equal(stats.longestStreak, 1)
  assert.equal(getStreakBadge(14).label, 'Iron Regular')
})

test('classifies live gym floor crowd occupancy levels', () => {
  assert.equal(getCrowdLevel(5, 40).label, 'Quiet Floor')
  assert.equal(getCrowdLevel(16, 40).label, 'Moderate')
  assert.equal(getCrowdLevel(28, 40).label, 'Peak Energy')
  assert.equal(getCrowdLevel(38, 40).label, 'Full Floor')
})
