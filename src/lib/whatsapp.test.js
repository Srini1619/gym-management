import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isWhatsAppSendSuccessful,
  whatsappFunctionErrorMessage,
} from './whatsapp.js'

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
