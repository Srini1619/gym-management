import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/http.ts'

async function verifySignature(rawBody: string, signatureHex: string, secret: string) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(rawBody))
  const expectedHex = Array.from(new Uint8Array(signed))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

  if (expectedHex.length !== signatureHex.length) {
    return false
  }
  let mismatch = 0
  for (let i = 0; i < expectedHex.length; i += 1) {
    mismatch |= expectedHex.charCodeAt(i) ^ signatureHex.charCodeAt(i)
  }
  return mismatch === 0
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST for Razorpay webhooks.' }, 405)
  }

  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() ?? ''
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!webhookSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Webhook server configuration is incomplete.' }, 500)
  }

  const signature = request.headers.get('x-razorpay-signature')?.trim().toLowerCase() ?? ''
  const rawBody = await request.text()
  if (!signature || !(await verifySignature(rawBody, signature, webhookSecret))) {
    return jsonResponse({ error: 'Invalid webhook signature.' }, 401)
  }

  let event: Record<string, unknown>
  try {
    event = JSON.parse(rawBody)
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400)
  }

  const eventName = typeof event.event === 'string' ? event.event : ''
  const payload = (event.payload ?? {}) as Record<string, unknown>
  const paymentWrapper = (payload.payment ?? {}) as Record<string, unknown>
  const paymentEntity = (paymentWrapper.entity ?? {}) as Record<string, unknown>
  const orderWrapper = (payload.order ?? {}) as Record<string, unknown>
  const orderEntity = (orderWrapper.entity ?? {}) as Record<string, unknown>
  const orderId = typeof paymentEntity.order_id === 'string'
    ? paymentEntity.order_id
    : typeof orderEntity.id === 'string'
      ? orderEntity.id
      : ''
  const paymentId = typeof paymentEntity.id === 'string' ? paymentEntity.id : ''
  const amountPaise = Number(paymentEntity.amount)

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  if (eventName === 'payment.captured' || eventName === 'order.paid') {
    if (!orderId || !paymentId || !Number.isFinite(amountPaise)) {
      return jsonResponse({ error: 'Missing order or payment fields.' }, 400)
    }

    const { data, error } = await serviceClient.rpc('complete_razorpay_payment', {
      p_razorpay_order_id: orderId,
      p_razorpay_payment_id: paymentId,
      p_amount_paise: Math.round(amountPaise),
    })
    if (error) {
      console.error('Failed to complete Razorpay payment:', error)
      return jsonResponse({ error: error.message }, 500)
    }

    return jsonResponse({ ok: true, result: data })
  }

  if (eventName === 'payment.failed' && orderId) {
    await serviceClient
      .from('razorpay_payment_orders')
      .update({ status: 'failed' })
      .eq('razorpay_order_id', orderId)
      .eq('status', 'created')
    return jsonResponse({ ok: true, status: 'marked_failed' })
  }

  return jsonResponse({ ok: true, ignored: eventName })
})
