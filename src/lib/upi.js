const UPI_ID_PATTERN = /^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$/
const UTR_PATTERN = /^\d{12}$/
const RAZORPAY_KEY_PATTERN = /^rzp_(test|live)_[A-Za-z0-9]+$/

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

export function validateRazorpaySettings(enabled, keyId) {
  const key = String(keyId ?? '').trim()
  if (!enabled && !key) {
    return null
  }
  if (enabled && !key) {
    return 'Enter your Razorpay Key ID (rzp_live_... or rzp_test_...) to enable automatic GPay/UPI recording.'
  }
  if (key && !RAZORPAY_KEY_PATTERN.test(key)) {
    return 'Enter a valid Razorpay Key ID starting with rzp_live_ or rzp_test_.'
  }
  return null
}

export function validateUpiTransactionId(value) {
  return UTR_PATTERN.test(String(value ?? '').trim())
    ? null
    : 'Enter the 12-digit UPI transaction ID / UTR.'
}

export function buildUpiPaymentUri(upiId, payeeName, amount, note = 'Gym Membership') {
  const settingsError = validateUpiSettings(upiId, payeeName)
  const payableAmount = Number(amount)

  if (settingsError || !upiId || !payeeName) {
    throw new Error(settingsError || 'UPI payment details are not configured.')
  }
  if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
    throw new Error('The selected membership plan does not have a payable price.')
  }

  const cleanNote = String(note || 'Gym Membership').trim().slice(0, 60) || 'Gym Membership'
  return `upi://pay?pa=${upiId.trim()}` +
    `&pn=${encodeURIComponent(payeeName.trim())}` +
    `&am=${payableAmount.toFixed(2)}` +
    `&cu=INR&tn=${encodeURIComponent(cleanNote)}`
}

export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser window.'))
  }
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay)
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay), { once: true })
      existing.addEventListener('error', () => reject(new Error('Could not load Razorpay checkout.')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay)
      } else {
        reject(new Error('Razorpay checkout did not initialize.'))
      }
    }
    script.onerror = () => reject(new Error('Could not load Razorpay checkout script.'))
    document.body.appendChild(script)
  })
}
