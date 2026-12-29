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
