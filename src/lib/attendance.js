export function isMembershipEligibleForAttendance(member, attendanceDate) {
  return (
    member.membership_start_date <= attendanceDate &&
    member.membership_end_date >= attendanceDate
  )
}

export function formatAttendanceTime(timestamp) {
  if (!timestamp) {
    return '—'
  }

  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date)
  const hour = parts.find((part) => part.type === 'hour')?.value
  const minute = parts.find((part) => part.type === 'minute')?.value
  const dayPeriod = parts.find((part) => part.type === 'dayPeriod')?.value.toUpperCase()

  return `${hour}:${minute} ${dayPeriod}`
}

export function getAttendanceDurationMinutes(checkInAt, checkOutAt) {
  if (!checkInAt || !checkOutAt) {
    return null
  }

  const checkInTime = Date.parse(checkInAt)
  const checkOutTime = Date.parse(checkOutAt)
  if (!Number.isFinite(checkInTime) || !Number.isFinite(checkOutTime) || checkOutTime < checkInTime) {
    return null
  }

  return Math.floor((checkOutTime - checkInTime) / 60_000)
}

export function getAttendancePunchStatus(record) {
  if (!record?.check_in_at) {
    return null
  }

  return record.check_out_at ? 'punched-out' : 'punched-in'
}

export function formatDurationMinutes(durationMinutes) {
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0) {
    return '—'
  }

  const totalMinutes = Math.floor(durationMinutes)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  const parts = []

  if (hours > 0) {
    parts.push(`${hours} hr${hours === 1 ? '' : 's'}`)
  }
  if (minutes > 0 || hours === 0) {
    parts.push(`${minutes} min${minutes === 1 ? '' : 's'}`)
  }

  return parts.join(' ')
}
