export const DEFAULT_PPL_EXERCISES = {
  push: [
    'Bench Press — 4 x 8',
    'Incline Dumbbell Press — 3 x 10',
    'Overhead Shoulder Press — 3 x 10',
    'Lateral Raises — 3 x 15',
    'Tricep Rope Pushdown — 3 x 12',
  ],
  pull: [
    'Pull-ups / Lat Pulldown — 4 x 10',
    'Seated Cable Row — 3 x 10',
    'Dumbbell Single-Arm Row — 3 x 10',
    'Face Pulls — 3 x 15',
    'Barbell / Dumbbell Bicep Curl — 3 x 12',
  ],
  legs: [
    'Barbell Back Squat — 4 x 8',
    'Romanian Deadlift — 3 x 10',
    'Leg Press — 3 x 12',
    'Walking Lunges — 3 x 12 each',
    'Standing Calf Raises — 4 x 15',
  ],
}

export const PPL_DAYS_META = [
  { key: 'push', label: 'Push', days: 'Mon & Thu', muscles: 'Chest · Shoulders · Triceps' },
  { key: 'pull', label: 'Pull', days: 'Tue & Fri', muscles: 'Back · Biceps · Rear Delts' },
  { key: 'legs', label: 'Legs', days: 'Wed & Sat', muscles: 'Quads · Hamstrings · Calves' },
]

// 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
export function getPplDayForWeekday(weekday) {
  if (weekday === 1 || weekday === 4) return 'push'
  if (weekday === 2 || weekday === 5) return 'pull'
  if (weekday === 3 || weekday === 6) return 'legs'
  return 'rest'
}

export function getWeekdayInIST(date = new Date()) {
  const short = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date)
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[short] ?? 0
}

export function getDayNameInIST(date = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

export function isPplPlan(workoutDays) {
  return Boolean(
    workoutDays &&
    typeof workoutDays === 'object' &&
    !Array.isArray(workoutDays) &&
    workoutDays.mode === 'ppl',
  )
}

export function normalizePplData(workoutDays) {
  if (isPplPlan(workoutDays)) {
    return {
      push: Array.isArray(workoutDays.push) ? workoutDays.push : DEFAULT_PPL_EXERCISES.push,
      pull: Array.isArray(workoutDays.pull) ? workoutDays.pull : DEFAULT_PPL_EXERCISES.pull,
      legs: Array.isArray(workoutDays.legs) ? workoutDays.legs : DEFAULT_PPL_EXERCISES.legs,
    }
  }
  return {
    push: [...DEFAULT_PPL_EXERCISES.push],
    pull: [...DEFAULT_PPL_EXERCISES.pull],
    legs: [...DEFAULT_PPL_EXERCISES.legs],
  }
}

export function getTodayWorkoutForPlan(workoutDays, weekday = getWeekdayInIST()) {
  if (isPplPlan(workoutDays)) {
    const key = getPplDayForWeekday(weekday)
    if (key === 'rest') {
      return {
        isPpl: true,
        dayKey: 'rest',
        label: 'Rest & Recovery',
        muscles: 'Active walk · Mobility · Stretch',
        exercises: [],
      }
    }
    const meta = PPL_DAYS_META.find((m) => m.key === key)
    const exercises = Array.isArray(workoutDays[key]) ? workoutDays[key] : []
    return {
      isPpl: true,
      dayKey: key,
      label: `${meta.label} Day`,
      muscles: meta.muscles,
      exercises,
    }
  }

  return {
    isPpl: false,
    dayKey: 'custom',
    label: "Today's Workout",
    muscles: '',
    exercises: Array.isArray(workoutDays) ? workoutDays : [],
  }
}
