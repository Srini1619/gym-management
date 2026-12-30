import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildGymWelcomeParams,
  buildGymInvoiceParams,
  buildInvoiceEmailData,
  formatInvoiceCurrency,
  getInvoiceDurationDays,
  isWhatsAppSendSuccessful,
  whatsappFunctionErrorMessage,
} from './whatsapp.js'

test('builds the two approved gym welcome template parameters', () => {
  assert.deepEqual(buildGymWelcomeParams(' Asha Rao ', ' Monthly '), ['Asha Rao', 'Monthly'])
  assert.throws(() => buildGymWelcomeParams('Asha Rao', ''), /details are incomplete/)
})

test('builds the approved ten-field gym invoice template parameters', () => {
  const params = buildGymInvoiceParams({
    member: {
      id: 'd6d8a204-a80e-433f-a3ec-511ce4df386b',
      full_name: 'Asha Rao',
      roll_number: '100',
      membership_plan: 'Monthly',
      membership_start_date: '2026-12-01',
      membership_end_date: '2026-12-30',
    },
    plan: { name: 'Monthly' },
    amount_paid: 500,
    plan_amount: 1000,
    pending_due: 500,
  }, 'https://gym.example.com/')

  assert.equal(params.length, 10)
  assert.equal(params[0], 'Asha Rao')
  assert.equal(params[1], 'https://gym.example.com/invoice/d6d8a204-a80e-433f-a3ec-511ce4df386b')
  assert.equal(params[2], '#100')
  assert.equal(params[3], 'Monthly')
  assert.equal(params[4], '30 days')
  assert.match(params[5], /1 Dec 2026/)
  assert.match(params[6], /30 Dec 2026/)
  assert.equal(params[7], formatInvoiceCurrency(500))
  assert.equal(params[8], formatInvoiceCurrency(1000))
  assert.equal(params[9], formatInvoiceCurrency(500))
})

test('builds the structured ten-field invoice email payload', () => {
  const emailData = buildInvoiceEmailData({
    member: {
      id: 'd6d8a204-a80e-433f-a3ec-511ce4df386b',
      full_name: 'Asha Rao',
      roll_number: '100',
      membership_plan: 'Monthly',
      membership_start_date: '2026-12-01',
      membership_end_date: '2026-12-30',
    },
    plan: { name: 'Monthly' },
    amount_paid: 500,
    plan_amount: 1000,
    pending_due: 500,
  }, 'https://gym.example.com/', 'REC-001')

  assert.equal(emailData.memberName, 'Asha Rao')
  assert.equal(emailData.rollNumber, '100')
  assert.equal(emailData.plan, 'Monthly')
  assert.equal(emailData.duration, '30 Days')
  assert.match(emailData.startDate, /1 Dec 2026/)
  assert.match(emailData.endDate, /30 Dec 2026/)
  assert.equal(emailData.amountPaid, 500)
  assert.equal(emailData.planAmount, 1000)
  assert.equal(emailData.pendingDue, 500)
  assert.equal(emailData.receiptNumber, 'REC-001')
  assert.equal(emailData.invoiceUrl, 'https://gym.example.com/invoice/d6d8a204-a80e-433f-a3ec-511ce4df386b')
})

test('calculates inclusive membership duration and rejects invalid dates', () => {
  assert.equal(getInvoiceDurationDays('2026-12-01', '2026-12-01'), 1)
  assert.equal(getInvoiceDurationDays('2026-12-01', '2026-12-30'), 30)
  assert.throws(() => getInvoiceDurationDays('2026-12-30', '2026-12-01'), /dates are invalid/)
})

test('recognizes custom and raw Meta WhatsApp success responses', () => {
  assert.equal(isWhatsAppSendSuccessful({ status: 'sent' }), true)
  assert.equal(isWhatsAppSendSuccessful({ success: true }), true)
  assert.equal(isWhatsAppSendSuccessful({
    messaging_product: 'whatsapp',
    messages: [{ id: 'wamid.accepted', message_status: 'accepted' }],
  }), true)
  assert.equal(isWhatsAppSendSuccessful({
    messages: [{ id: 'wamid.accepted', message_status: 'accepted' }],
  }), true)
  assert.equal(isWhatsAppSendSuccessful({ status: 'pending' }), false)
  assert.equal(isWhatsAppSendSuccessful({ messages: [{ message_status: 'accepted' }] }), false)
})

test('includes the HTTP status and provider error returned by a WhatsApp function', async () => {
  const error = new Error('Edge Function returned a non-2xx status code')
  error.context = new Response(
    JSON.stringify({ error: { message: 'Invalid OAuth access token.' } }),
    { status: 401 },
  )

  assert.equal(
    await whatsappFunctionErrorMessage(error),
    'HTTP 401: Invalid OAuth access token.',
  )
})

test('keeps a useful fallback when there is no function response body', async () => {
  assert.equal(
    await whatsappFunctionErrorMessage(new Error('Network unavailable')),
    'Network unavailable',
  )
})
