function toEpochDay(isoDate) {
  const timestamp = Date.parse(`${String(isoDate).slice(0, 10)}T00:00:00Z`)
  return Number.isFinite(timestamp) ? Math.floor(timestamp / 86_400_000) : null
}

export function getStreakBadge(streak) {
  const days = Number(streak) || 0
  if (days >= 60) return { label: 'Unstoppable', tier: 'mythic', min: 60 }
  if (days >= 30) return { label: '30-Day Beast', tier: 'platinum', min: 30 }
  if (days >= 14) return { label: 'Iron Regular', tier: 'cobalt', min: 14 }
  if (days >= 7) return { label: '7-Day Warrior', tier: 'silver', min: 7 }
  if (days >= 3) return { label: 'Rising', tier: 'starter', min: 3 }
  return { label: 'First Rep', tier: 'rookie', min: 0 }
}

export function calculateAttendanceStats(records, todayIso) {
  const todayDay = toEpochDay(todayIso)
  if (todayDay === null || !Array.isArray(records) || records.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      visits30d: 0,
      totalPresent: 0,
      badge: getStreakBadge(0),
    }
  }

  const presentDays = Array.from(
    new Set(
      records
        .filter((record) => record?.status === 'present' && record?.attendance_date)
        .map((record) => toEpochDay(record.attendance_date))
        .filter((day) => day !== null && day <= todayDay),
    ),
  ).sort((a, b) => a - b)

  if (presentDays.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      visits30d: 0,
      totalPresent: 0,
      badge: getStreakBadge(0),
    }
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
  return {
    currentStreak,
    longestStreak,
    visits30d,
    totalPresent: presentDays.length,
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
