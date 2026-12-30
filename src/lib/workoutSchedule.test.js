import assert from 'node:assert/strict'
import test from 'node:test'
import { getPplDayForWeekday, getTodayWorkoutForPlan } from './workoutSchedule.js'

test('maps Mon/Thu to push, Tue/Fri to pull, Wed/Sat to legs, Sun to rest', () => {
  assert.equal(getPplDayForWeekday(1), 'push') // Monday
  assert.equal(getPplDayForWeekday(4), 'push') // Thursday
  assert.equal(getPplDayForWeekday(2), 'pull') // Tuesday
  assert.equal(getPplDayForWeekday(5), 'pull') // Friday
  assert.equal(getPplDayForWeekday(3), 'legs') // Wednesday
  assert.equal(getPplDayForWeekday(6), 'legs') // Saturday
  assert.equal(getPplDayForWeekday(0), 'rest') // Sunday
})

test('returns custom PPL exercises for today and rest day on Sunday', () => {
  const plan = {
    mode: 'ppl',
    push: ['Custom Bench 4x8'],
    pull: ['Custom Row 4x10'],
    legs: ['Custom Squat 4x6'],
  }
  assert.deepEqual(getTodayWorkoutForPlan(plan, 1).exercises, ['Custom Bench 4x8'])
  assert.equal(getTodayWorkoutForPlan(plan, 2).label, 'Pull Day')
  assert.deepEqual(getTodayWorkoutForPlan(plan, 6).exercises, ['Custom Squat 4x6'])
  assert.equal(getTodayWorkoutForPlan(plan, 0).dayKey, 'rest')
})

test('keeps backward compatibility with legacy flat exercise arrays', () => {
  const legacy = ['Squat 3x10', 'Pushup 3x12']
  const result = getTodayWorkoutForPlan(legacy, 1)
  assert.equal(result.isPpl, false)
  assert.deepEqual(result.exercises, legacy)
})
