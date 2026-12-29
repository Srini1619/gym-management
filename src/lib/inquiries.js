const PHONE_PATTERN = /^[+0-9(). -]{7,30}$/
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function validateInquiry(values, leadType, plans = []) {
  const fullName = String(values.full_name ?? '').trim()
  const phoneNumber = String(values.phone_number ?? '').trim()
  const email = String(values.email ?? '').trim()
  const message = String(values.message ?? '').trim()

  if (fullName.length < 2 || fullName.length > 120) {
    return 'Enter a name between 2 and 120 characters.'
  }
  if (!PHONE_PATTERN.test(phoneNumber)) {
    return 'Enter a phone number with 7–30 digits or standard phone symbols.'
  }
  if (email.length < 3 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return 'Enter a valid email address of 254 characters or fewer.'
  }
  if (leadType === 'registration') {
    if (!plans.some((plan) => plan.name === values.preferred_plan)) {
      return 'Choose a current membership plan.'
    }
    return null
  }
  if (leadType === 'contact') {
    if (message.length < 1 || message.length > 2000) {
      return 'Enter a message of up to 2,000 characters.'
    }
    return null
  }
  return 'Choose a valid inquiry type.'
}
