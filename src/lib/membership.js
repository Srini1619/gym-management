export const MEMBERSHIP_PLANS = [
  { name: 'Monthly', months: 1 },
  { name: '3 Months', months: 3 },
  { name: '6 Months', months: 6 },
  { name: '1 Year', months: 12 },
]

export function localDateISO(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function addMonths(dateValue, months) {
  if (!dateValue || !Number.isInteger(months) || months < 1) {
    return ''
  }

  const [year, month, day] = dateValue.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

export function addDays(dateValue, days) {
  if (!dateValue || !Number.isInteger(days)) {
    return ''
  }

  const timestamp = Date.parse(`${dateValue}T00:00:00Z`)
  if (!Number.isFinite(timestamp)) {
    return ''
  }

  return new Date(timestamp + days * 86_400_000).toISOString().slice(0, 10)
}

export function getMembershipStatus(member, today = localDateISO()) {
  if (member.membership_end_date < today) {
    return 'expired'
  }

  if (member.membership_start_date > today) {
    return 'upcoming'
  }

  const daysRemaining =
    (Date.parse(`${member.membership_end_date}T00:00:00Z`) -
      Date.parse(`${today}T00:00:00Z`)) /
    86_400_000

  return daysRemaining <= 7 ? 'expiring-soon' : 'active'
}

export function formatDate(dateValue) {
  if (!dateValue) {
    return '—'
  }

  const [year, month, day] = dateValue.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

export function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
    style: 'currency',
  }).format(Number(amount) || 0)
}
