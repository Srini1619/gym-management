export const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
]

export function paymentAmountError(value, balanceDue) {
  const amount = Number(value)
  const balance = Number(balanceDue)

  if (!Number.isFinite(amount) || amount <= 0) {
    return 'Enter an amount greater than zero.'
  }

  if (!Number.isFinite(balance) || balance <= 0) {
    return 'This member has no outstanding balance.'
  }

  if (Math.round(amount * 100) > Math.round(balance * 100)) {
    return 'Payment cannot exceed the outstanding balance.'
  }

  return ''
}
