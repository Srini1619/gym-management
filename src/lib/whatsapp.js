export const WHATSAPP_TEMPLATES = [
  {
    key: 'welcome',
    label: 'Welcome',
    description: 'Send after inviting a new member or welcoming them to the gym.',
  },
  {
    key: 'registration_confirmation',
    label: 'Registration confirmation',
    description: 'Confirm that a public registration request was received.',
  },
  {
    key: 'expiry_7_day',
    label: '7-day expiry reminder',
    description: 'Remind a member one week before their membership ends.',
  },
  {
    key: 'expiry_1_day',
    label: '1-day expiry reminder',
    description: 'Remind a member the day before their membership ends.',
  },
  {
    key: 'expired',
    label: 'Expired notice',
    description: 'Notify a member after their membership has ended.',
  },
  {
    key: 'payment_confirmation',
    label: 'Payment confirmation',
    description: 'Confirm a payment already recorded in the Payments module.',
  },
]

export function whatsappTemplateLabel(templateKey) {
  return WHATSAPP_TEMPLATES.find((template) => template.key === templateKey)?.label
    ?? templateKey
}

export function formatInvoiceDate(value) {
  if (!value) {
    return '—'
  }
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invoice dates must be valid calendar dates.')
  }
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function formatInvoiceCurrency(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) {
    throw new Error('Invoice amounts must be valid numbers.')
  }
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(amount)
}

export function getInvoiceDurationDays(startDate, endDate) {
  const start = Date.parse(`${String(startDate ?? '').slice(0, 10)}T00:00:00Z`)
  const end = Date.parse(`${String(endDate ?? '').slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw new Error('Invoice membership dates are invalid.')
  }
  return Math.floor((end - start) / 86_400_000) + 1
}

export function buildGymWelcomeParams(memberName, planName) {
  const params = [memberName, planName].map((value) => String(value ?? '').trim())
  if (params.some((value) => !value)) {
    throw new Error('Welcome message details are incomplete.')
  }
  return params
}

export function buildGymInvoiceParams(invoice, origin) {
  const member = invoice?.member
  if (!member?.id || !member.roll_number || !member.full_name || !origin) {
    throw new Error('Invoice details are incomplete.')
  }

  const invoiceUrl = `${origin.replace(/\/+$/, '')}/invoice/${encodeURIComponent(member.id)}`
  const duration = `${getInvoiceDurationDays(
    member.membership_start_date,
    member.membership_end_date,
  )} days`

  return [
    member.full_name,
    invoiceUrl,
    `#${member.roll_number}`,
    invoice.plan?.name || member.membership_plan,
    duration,
    formatInvoiceDate(member.membership_start_date),
    formatInvoiceDate(member.membership_end_date),
    formatInvoiceCurrency(invoice.amount_paid),
    formatInvoiceCurrency(invoice.plan_amount),
    formatInvoiceCurrency(invoice.pending_due),
  ]
}

export function buildInvoiceEmailData(invoice, origin, receiptNumber = '') {
  const member = invoice?.member
  if (!member?.id || !member.roll_number || !member.full_name || !origin) {
    throw new Error('Invoice details are incomplete.')
  }

  return {
    memberName: member.full_name,
    rollNumber: String(member.roll_number),
    plan: invoice.plan?.name || member.membership_plan,
    duration: `${getInvoiceDurationDays(
      member.membership_start_date,
      member.membership_end_date,
    )} Days`,
    startDate: formatInvoiceDate(member.membership_start_date),
    endDate: formatInvoiceDate(member.membership_end_date),
    amountPaid: Number(invoice.amount_paid ?? 0),
    planAmount: Number(invoice.plan_amount ?? 0),
    pendingDue: Number(invoice.pending_due ?? 0),
    receiptNumber: String(receiptNumber ?? '').trim(),
    invoiceUrl: `${origin.replace(/\/+$/, '')}/invoice/${encodeURIComponent(member.id)}`,
  }
}

export function isWhatsAppSendSuccessful(data) {
  return Boolean(
    data &&
    typeof data === 'object' &&
    (
      data.status === 'sent' ||
      data.success === true ||
      data.messaging_product === 'whatsapp' ||
      (Array.isArray(data.messages) && typeof data.messages[0]?.id === 'string' && data.messages[0].id)
    ),
  )
}

export async function whatsappFunctionErrorMessage(error) {
  const fallback = error instanceof Error && error.message
    ? error.message
    : 'The WhatsApp request failed.'
  const context = error && typeof error === 'object' ? error.context : null
  if (!context || typeof context.clone !== 'function') {
    return fallback
  }

  const status = Number.isInteger(context.status) ? `HTTP ${context.status}` : 'HTTP error'
  let responseText
  try {
    responseText = await context.clone().text()
  } catch {
    return `${status}: ${fallback}`
  }
  if (!responseText.trim()) {
    return `${status}: ${fallback}`
  }

  let responseBody
  try {
    responseBody = JSON.parse(responseText)
  } catch {
    return `${status}: ${responseText.slice(0, 500)}`
  }

  const responseError = responseBody && typeof responseBody === 'object'
    ? responseBody.error
    : null
  const message = typeof responseError === 'string'
    ? responseError
    : responseError && typeof responseError === 'object'
      ? responseError.message
      : responseBody?.message

  return `${status}: ${
    typeof message === 'string' && message.trim()
      ? message.slice(0, 500)
      : fallback
  }`
}
