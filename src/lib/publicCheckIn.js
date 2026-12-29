const NUMERIC_ROLL_NUMBER_PATTERN = /^[1-9]\d{2,8}$/
const LEGACY_ROLL_NUMBER_PATTERN = /^GYM-\d{5,}$/i
const PHONE_INPUT_PATTERN = /^[+0-9(). -]+$/

export function validatePublicCheckInIdentifier(value) {
  const identifier = String(value ?? '').trim()
  if (identifier.length < 3 || identifier.length > 80) {
    return 'Enter your roll number or registered phone number.'
  }
  if (
    NUMERIC_ROLL_NUMBER_PATTERN.test(identifier) ||
    LEGACY_ROLL_NUMBER_PATTERN.test(identifier)
  ) {
    return null
  }
  if (!PHONE_INPUT_PATTERN.test(identifier)) {
    return 'Use a numeric roll number such as 100 or a registered phone number.'
  }

  const digitCount = identifier.replace(/\D/g, '').length
  if (digitCount < 8 || digitCount > 15) {
    return 'Enter a phone number with 8–15 digits.'
  }
  return null
}
