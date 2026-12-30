const E164_PATTERN = /^\+[1-9]\d{7,14}$/
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const PHONE_INPUT_PATTERN = /^[+0-9().\s-]+$/

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''))) {
    return false
  }
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function normalizeWhatsAppPhone(value) {
  const input = String(value ?? '').trim()
  if (!PHONE_INPUT_PATTERN.test(input)) {
    return null
  }
  const digits = input.replace(/\D/g, '')
  if (!input.startsWith('+') && digits.length !== 10) {
    return null
  }
  const normalized = `+${digits.length === 10 && !input.startsWith('+') ? `91${digits}` : digits}`
  return E164_PATTERN.test(normalized) ? normalized : null
}

export function normalizeWhatsAppApiPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits.length === 10 ? `91${digits}` : digits
}

export function validateSelfRegistration(values, plans = []) {
  const fullName = String(values.full_name ?? '').trim()
  const email = String(values.email ?? '').trim()
  const emergencyContact = String(values.emergency_contact ?? '').trim()
  const notes = String(values.message ?? '').trim()

  if (!values.whatsapp_consent) {
    return 'Confirm that you agree to receive one WhatsApp registration confirmation.'
  }
  if (fullName.length < 2 || fullName.length > 120) {
    return 'Enter a name between 2 and 120 characters.'
  }
  if (!normalizeWhatsAppPhone(values.phone_number)) {
    return 'Enter a WhatsApp number with its country code, or a 10-digit Indian number.'
  }
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) {
    return 'Enter a valid email address of 254 characters or fewer.'
  }
  if (emergencyContact && !normalizeWhatsAppPhone(emergencyContact)) {
    return 'Enter an emergency contact with its country code, or a 10-digit Indian number.'
  }
  if (!plans.some((plan) => plan.name === values.preferred_plan)) {
    return 'Choose a current membership plan.'
  }
  if (!isValidDate(values.preferred_start_date)) {
    return 'Choose a preferred start date.'
  }
  if (notes.length > 2000) {
    return 'Keep notes to 2,000 characters or fewer.'
  }
  return null
}

export function validatePublicBaseUrl(value) {
  const input = String(value ?? '').trim()
  if (!input) {
    return 'Enter your public website URL.'
  }

  let url
  try {
    url = new URL(input)
  } catch {
    return 'Enter a complete URL, such as https://gym.example.com.'
  }

  const localHost = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    (!localHost && url.protocol !== 'https:') ||
    url.username ||
    url.password ||
    !['', '/'].includes(url.pathname) ||
    url.search ||
    url.hash
  ) {
    return 'Use an HTTPS site URL without a page path, query, or fragment. HTTP is allowed only for localhost.'
  }

  return null
}
