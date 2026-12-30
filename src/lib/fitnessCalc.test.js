import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateBmi, recommendPlan } from './fitnessCalc.js'

test('calculates BMI and category accurately', () => {
  const healthy = calculateBmi(175, 70)
  assert.equal(healthy.value, 22.9)
  assert.equal(healthy.category, 'Healthy')

  const under = calculateBmi(180, 55)
  assert.equal(under.category, 'Underweight')

  const over = calculateBmi(170, 80)
  assert.equal(over.category, 'Overweight')
})

test('recommends plan and training split matching live plans', () => {
  const plans = [
    { name: 'Monthly', duration_months: 1, price: 1200 },
    { name: '3 Months', duration_months: 3, price: 3000 },
    { name: '6 Months', duration_months: 6, price: 5000 },
    { name: '1 Year', duration_months: 12, price: 9000 },
  ]
  const rec = recommendPlan({ heightCm: 175, weightKg: 72, goal: 'muscle_gain', daysPerWeek: 5 }, plans)
  assert.equal(rec.split, 'Push / Pull / Legs')
  assert.equal(rec.recommendedPlanName, '6 Months')
})
