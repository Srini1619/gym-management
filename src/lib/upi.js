const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/
const UTR_PATTERN = /^\d{12}$/

export function validateUpiSettings(upiId, payeeName) {
  const id = String(upiId ?? '').trim()
  const name = String(payeeName ?? '').trim()

  if (!id && !name) {
    return null
  }
  if (!id || !name) {
    return 'Enter both the UPI ID and payee name, or clear both to disable UPI.'
  }
  if (!UPI_ID_PATTERN.test(id)) {
    return 'Enter a valid UPI ID, such as gym@okaxis.'
  }
  if (name.length < 2 || name.length > 100) {
    return 'Enter a payee name between 2 and 100 characters.'
  }
  return null
}

export function validateUpiTransactionId(value) {
  return UTR_PATTERN.test(String(value ?? '').trim())
    ? null
    : 'Enter the 12-digit UPI transaction ID / UTR.'
}

export function buildUpiPaymentUri(upiId, payeeName, amount) {
  const settingsError = validateUpiSettings(upiId, payeeName)
  const payableAmount = Number(amount)

  if (settingsError || !upiId || !payeeName) {
    throw new Error(settingsError || 'UPI payment details are not configured.')
  }
  if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
    throw new Error('The selected membership plan does not have a payable price.')
  }

  return `upi://pay?pa=${upiId.trim()}` +
    `&pn=${encodeURIComponent(payeeName.trim())}` +
    `&am=${payableAmount.toFixed(2)}` +
    '&cu=INR&tn=Gym%20Membership'
}
