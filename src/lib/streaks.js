function toEpochDay(isoDate) {
  const timestamp = Date.parse(`${String(isoDate).slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(timestamp) ? Math.floor(timestamp / 86_400_000) : null
}

export const STREAK_BADGES = [
  { key: 'rookie', label: 'First Rep', tier: 'rookie', min: 0, desc: 'Start your journey' },
  { key: 'starter', label: 'Rising', tier: 'starter', min: 3, desc: '3-day streak' },
  { key: 'silver', label: '7-Day Warrior', tier: 'silver', min: 7, desc: '7-day streak' },
  { key: 'cobalt', label: 'Iron Regular', tier: 'cobalt', min: 14, desc: '14-day streak' },
  { key: 'platinum', label: '30-Day Beast', tier: 'platinum', min: 30, desc: '30-day streak' },
  { key: 'mythic', label: 'Unstoppable', tier: 'mythic', min: 60, desc: '60-day streak' },
]

export const RANK_LEVELS = [
  { label: 'Rookie', min: 0, next: 100 },
  { label: 'Regular', min: 100, next: 300 },
  { label: 'Athlete', min: 300, next: 650 },
  { label: 'Iron Beast', min: 650, next: 1200 },
  { label: 'Legend', min: 1200, next: null },
]

export function getStreakBadge(streak) {
  const days = Number(streak) || 0
  for (let i = STREAK_BADGES.length - 1; i >= 0; i -= 1) {
    if (days >= STREAK_BADGES[i].min) {
      return STREAK_BADGES[i]
    }
  }
  return STREAK_BADGES[0]
}

export function getMemberRank(points) {
  const pts = Math.max(Number(points) || 0, 0)
  let current = RANK_LEVELS[0]
  for (let i = RANK_LEVELS.length - 1; i >= 0; i -= 1) {
    if (pts >= RANK_LEVELS[i].min) {
      current = RANK_LEVELS[i]
      break
    }
  }
  const progressPct = current.next
    ? Math.min(Math.round(((pts - current.min) / (current.next - current.min)) * 100), 100)
    : 100
  return {
    label: current.label,
    points: pts,
    nextPoints: current.next,
    progressPct,
  }
}

export function calculateAttendanceStats(records, todayIso) {
  const todayDay = toEpochDay(todayIso)
  const monthPrefix = String(todayIso ?? '').slice(0, 7)

  const empty = {
    currentStreak: 0,
    longestStreak: 0,
    visits30d: 0,
    visitsThisMonth: 0,
    monthPresentDates: [],
    totalPresent: 0,
    points: 0,
    rank: getMemberRank(0),
    badge: getStreakBadge(0),
  }

  if (todayDay === null || !Array.isArray(records) || records.length === 0) {
    return empty
  }

  const presentIsoSet = new Set(
    records
      .filter((record) => record?.status === 'present' && record?.attendance_date)
      .map((record) => String(record.attendance_date).slice(0, 10))
      .filter((iso) => {
        const day = toEpochDay(iso)
        return day !== null && day <= todayDay
      }),
  )

  const presentDays = Array.from(presentIsoSet)
    .map((iso) => toEpochDay(iso))
    .sort((a, b) => a - b)

  if (presentDays.length === 0) {
    return empty
  }

  let longestStreak = 1
  let run = 1
  for (let i = 1; i < presentDays.length; i += 1) {
    if (presentDays[i] === presentDays[i - 1] + 1) {
      run += 1
      if (run > longestStreak) longestStreak = run
    } else {
      run = 1
    }
  }

  const lastDay = presentDays[presentDays.length - 1]
  let currentStreak = 0
  if (lastDay >= todayDay - 1) {
    currentStreak = 1
    for (let i = presentDays.length - 2; i >= 0; i -= 1) {
      if (presentDays[i] === presentDays[i + 1] - 1) {
        currentStreak += 1
      } else {
        break
      }
    }
  }

  const visits30d = presentDays.filter((day) => day >= todayDay - 29).length
  const monthPresentDates = Array.from(presentIsoSet)
    .filter((iso) => iso.startsWith(monthPrefix))
    .sort()
  const visitsThisMonth = monthPresentDates.length

  // Points: 10 per visit + streak milestone bonuses
  let points = presentDays.length * 10
  if (longestStreak >= 7) points += 50
  if (longestStreak >= 14) points += 150
  if (longestStreak >= 30) points += 300

  return {
    currentStreak,
    longestStreak,
    visits30d,
    visitsThisMonth,
    monthPresentDates,
    totalPresent: presentDays.length,
    points,
    rank: getMemberRank(points),
    badge: getStreakBadge(currentStreak),
  }
}

export function getCrowdLevel(inside, capacity) {
  const cap = Math.max(Number(capacity) || 40, 1)
  const count = Math.max(Number(inside) || 0, 0)
  const percent = Math.min(Math.round((count / cap) * 100), 100)

  if (percent >= 85) return { label: 'Full Floor', tone: 'full', percent }
  if (percent >= 60) return { label: 'Peak Energy', tone: 'busy', percent }
  if (percent >= 30) return { label: 'Moderate', tone: 'moderate', percent }
  return { label: 'Quiet Floor', tone: 'quiet', percent }
}
