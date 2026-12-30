export const FITNESS_GOALS = [
  { id: 'fat_loss', label: 'Fat Loss', summary: 'Lean cut + steady cardio conditioning' },
  { id: 'muscle_gain', label: 'Muscle Gain', summary: 'Hypertrophy split + calorie surplus' },
  { id: 'strength', label: 'Strength', summary: 'Compound lifts + progressive overload' },
  { id: 'general', label: 'General Fitness', summary: 'Balanced energy, mobility & stamina' },
]

export function calculateBmi(heightCm, weightKg) {
  const h = Number(heightCm)
  const w = Number(weightKg)
  if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) {
    return null
  }
  const meters = h / 100
  const value = Number((w / (meters * meters)).toFixed(1))
  let category = 'Healthy'
  let tone = 'good'
  if (value < 18.5) {
    category = 'Underweight'
    tone = 'info'
  } else if (value >= 30) {
    category = 'High BMI'
    tone = 'alert'
  } else if (value >= 25) {
    category = 'Overweight'
    tone = 'warn'
  }
  return { value, category, tone }
}

export function recommendPlan({ heightCm, weightKg, goal = 'general', daysPerWeek = 4 }, plans = []) {
  const bmi = calculateBmi(heightCm, weightKg)
  const days = Math.min(Math.max(Number(daysPerWeek) || 4, 2), 6)

  let split = 'Full Body 3-Day'
  if (days >= 5 && (goal === 'muscle_gain' || goal === 'strength')) {
    split = 'Push / Pull / Legs'
  } else if (days >= 4) {
    split = 'Upper / Lower Split'
  } else if (goal === 'fat_loss') {
    split = 'Metabolic Circuit + Walk'
  }

  let targetMonths = 3
  let reason = 'Enough time to build a consistent training habit and see measurable results.'
  if (goal === 'muscle_gain' || (bmi && bmi.value >= 28)) {
    targetMonths = 6
    reason = 'Visible recomposition and lean muscle growth work best over a committed 6-month block.'
  } else if (goal === 'strength' && days >= 5) {
    targetMonths = 12
    reason = 'Long-horizon progressive overload unlocks major compound lift PRs all year.'
  } else if (goal === 'general' && days <= 3) {
    targetMonths = 1
    reason = 'Start strong for 30 days, lock your routine, then upgrade anytime.'
  }

  const matched =
    plans.find((plan) => Number(plan.duration_months) === targetMonths) ||
    plans.find((plan) => Number(plan.duration_months) >= targetMonths) ||
    plans[0] ||
    null

  return {
    bmi,
    split,
    targetMonths,
    reason,
    recommendedPlanName: matched?.name || (targetMonths === 1 ? 'Monthly' : `${targetMonths} Months`),
    recommendedPlan: matched,
  }
}
