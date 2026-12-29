const HEADER_FIELDS = new Map([
  ['rollnumber', 'roll_number'],
  ['membername', 'full_name'],
  ['fullname', 'full_name'],
  ['name', 'full_name'],
  ['phonenumber', 'phone_number'],
  ['mobile', 'phone_number'],
  ['mobilenumber', 'phone_number'],
  ['email', 'email'],
  ['emailaddress', 'email'],
  ['joindate', 'join_date'],
  ['membershipplan', 'membership_plan'],
  ['plan', 'membership_plan'],
  ['startdate', 'membership_start_date'],
  ['membershipstartdate', 'membership_start_date'],
  ['enddate', 'membership_end_date'],
  ['membershipenddate', 'membership_end_date'],
  ['fees', 'membership_fees'],
  ['fee', 'membership_fees'],
  ['membershipfees', 'membership_fees'],
])

const REQUIRED_COLUMNS = [
  ['roll_number', 'Roll Number'],
  ['full_name', 'Member Name'],
  ['phone_number', 'Phone Number'],
  ['join_date', 'Join Date'],
  ['membership_plan', 'Membership Plan'],
  ['membership_start_date', 'Start Date'],
  ['membership_end_date', 'End Date'],
  ['membership_fees', 'Fees'],
]

const DAY_MILLISECONDS = 86_400_000
const MAX_MEMBER_FEE = 9_999_999_999.99

export function normalizeImportHeader(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function mapMemberImportHeaders(headers) {
  const columns = new Map()
  const errors = []

  headers.forEach((header, index) => {
    const field = HEADER_FIELDS.get(normalizeImportHeader(header))
    if (!field) {
      return
    }
    if (columns.has(field)) {
      errors.push(`More than one column maps to ${REQUIRED_COLUMNS.find(([key]) => key === field)?.[1] ?? field}.`)
      return
    }
    columns.set(field, index)
  })

  const missing = REQUIRED_COLUMNS
    .filter(([field]) => !columns.has(field))
    .map(([, label]) => label)

  if (missing.length > 0) {
    errors.unshift(`Missing required columns: ${missing.join(', ')}.`)
  }

  return { columns, errors }
}

function unwrapCellValue(value) {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text ?? '').join('')
    }
    if ('text' in value) {
      return value.text
    }
    if ('result' in value) {
      return value.result
    }
  }
  return value
}

function cellText(value) {
  const unwrapped = unwrapCellValue(value)
  if (unwrapped === null || unwrapped === undefined) {
    return ''
  }
  return String(unwrapped).trim()
}

function isValidCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function parseImportDate(value) {
  const unwrapped = unwrapCellValue(value)
  if (unwrapped instanceof Date) {
    return Number.isNaN(unwrapped.getTime()) ? '' : unwrapped.toISOString().slice(0, 10)
  }
  if (typeof unwrapped === 'number' && Number.isFinite(unwrapped) && unwrapped >= 1) {
    const timestamp = Math.floor((unwrapped - 25_569) * DAY_MILLISECONDS)
    const date = new Date(timestamp)
    return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10)
  }

  const text = cellText(unwrapped)
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (isoMatch) {
    const [, yearText, monthText, dayText] = isoMatch
    const year = Number(yearText)
    const month = Number(monthText)
    const day = Number(dayText)
    return isValidCalendarDate(year, month, day)
      ? `${yearText}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      : ''
  }

  const localMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text)
  if (localMatch) {
    const [, dayText, monthText, yearText] = localMatch
    const year = Number(yearText)
    const month = Number(monthText)
    const day = Number(dayText)
    if (isValidCalendarDate(year, month, day)) {
      return `${yearText}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }

  return ''
}

function parseFee(value) {
  const text = cellText(value).replace(/^INR\s*/i, '').replace(/[₹,\s]/g, '')
  if (!text) {
    return null
  }

  const amount = Number(text)
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > MAX_MEMBER_FEE ||
    Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
  ) {
    return null
  }
  return Math.round(amount * 100) / 100
}

function planNameForInput(value, planNames) {
  const plan = planNames.get(cellText(value).toLocaleLowerCase())
  return plan ?? ''
}

export function validateMemberImportRows(rows, plans) {
  const errors = []
  const validMembers = []
  const planNames = new Map(
    plans.map((plan) => [String(plan.name).trim().toLocaleLowerCase(), plan.name]),
  )
  const seenRollNumbers = new Map()
  const seenIdentities = new Map()

  for (const row of rows) {
    const values = row.values ?? {}
    const empty = Object.values(values).every((value) => cellText(value) === '')
    if (empty) {
      continue
    }

    const rowErrors = []
    const sourceRollNumber = cellText(values.roll_number)
    const fullName = cellText(values.full_name)
    const phoneNumber = cellText(values.phone_number)
    const email = cellText(values.email)
    const joinDate = parseImportDate(values.join_date)
    const membershipPlan = planNameForInput(values.membership_plan, planNames)
    const membershipStartDate = parseImportDate(values.membership_start_date)
    const membershipEndDate = parseImportDate(values.membership_end_date)
    const membershipFees = parseFee(values.membership_fees)

    if (!sourceRollNumber || sourceRollNumber.length > 30) {
      rowErrors.push('Roll Number is required and must be 30 characters or fewer.')
    } else {
      const normalizedRollNumber = sourceRollNumber.toLocaleLowerCase()
      if (seenRollNumbers.has(normalizedRollNumber)) {
        rowErrors.push(`Roll Number duplicates row ${seenRollNumbers.get(normalizedRollNumber)}.`)
      } else {
        seenRollNumbers.set(normalizedRollNumber, row.rowNumber)
      }
    }
    if (!fullName || fullName.length > 120) {
      rowErrors.push('Member Name is required and must be 120 characters or fewer.')
    }
    if (phoneNumber.length < 7 || phoneNumber.length > 30) {
      rowErrors.push('Phone Number must be between 7 and 30 characters.')
    }
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      rowErrors.push('Email is not a valid email address.')
    }
    if (!joinDate) {
      rowErrors.push('Join Date is missing or invalid.')
    }
    if (!membershipPlan) {
      rowErrors.push('Membership Plan must match a plan configured in Supabase.')
    }
    if (!membershipStartDate) {
      rowErrors.push('Start Date is missing or invalid.')
    }
    if (!membershipEndDate) {
      rowErrors.push('End Date is missing or invalid.')
    }
    if (membershipStartDate && membershipEndDate && membershipEndDate < membershipStartDate) {
      rowErrors.push('End Date cannot be before Start Date.')
    }
    if (membershipFees === null) {
      rowErrors.push('Fees must be a valid amount with no more than two decimal places.')
    }
    if (fullName && phoneNumber && joinDate) {
      const identity = `${fullName.toLocaleLowerCase()}|${phoneNumber.toLocaleLowerCase()}|${joinDate}`
      if (seenIdentities.has(identity)) {
        rowErrors.push(`Member details duplicate row ${seenIdentities.get(identity)}.`)
      } else {
        seenIdentities.set(identity, row.rowNumber)
      }
    }

    if (rowErrors.length > 0) {
      errors.push({ rowNumber: row.rowNumber, messages: rowErrors })
      continue
    }

    validMembers.push({
      rowNumber: row.rowNumber,
      sourceRollNumber,
      full_name: fullName,
      phone_number: phoneNumber,
      email: email || null,
      join_date: joinDate,
      membership_plan: membershipPlan,
      membership_start_date: membershipStartDate,
      membership_end_date: membershipEndDate,
      membership_fees: membershipFees,
      payment_status: 'pending',
    })
  }

  return { members: validMembers, errors }
}
