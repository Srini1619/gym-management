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
