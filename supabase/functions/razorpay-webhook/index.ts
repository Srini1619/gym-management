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

function formatDate(iso: string) {
  const [year, month, day] = String(iso).slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(value)
}

function durationDays(startIso: string, endIso: string) {
  const start = Date.parse(`${String(startIso).slice(0, 10)}T00:00:00Z`)
  const end = Date.parse(`${String(endIso).slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 30
  return Math.floor((end - start) / 86_400_000) + 1
}

function normalizePhone(value: string) {
  const digits = String(value ?? '').replace(/\D/g, '')
  return digits.length === 10 ? `91${digits}` : digits
}

async function sendInvoiceWhatsApp(
  serviceClient: ReturnType<typeof createClient>,
  memberId: string,
  originBase: string,
) {
  const token = Deno.env.get('WHATSAPP_TOKEN')?.trim() ?? ''
  const phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')?.trim() ?? ''
  if (!token || !phoneId || !memberId) {
    return { skipped: 'missing_whatsapp_credentials' }
  }

  const { data: invoice, error: invError } = await serviceClient.rpc('get_public_invoice', {
    p_member_id: memberId,
  })
  if (invError || !invoice?.member) {
    return { skipped: 'invoice_lookup_failed' }
  }

  const member = invoice.member
  const { data: contactRow } = await serviceClient
    .from('members')
    .select('phone_number')
    .eq('id', memberId)
    .maybeSingle()
  const phone = normalizePhone(contactRow?.phone_number ?? '')
  if (!/^\d{8,15}$/.test(phone)) {
    return { skipped: 'invalid_phone' }
  }

  const invoiceUrl = `${originBase.replace(/\/+$/, '')}/invoice/${encodeURIComponent(member.id)}`
  const params = [
    String(member.full_name),
    invoiceUrl,
    `#${member.roll_number}`,
    String(invoice.plan?.name || member.membership_plan),
    `${durationDays(member.membership_start_date, member.membership_end_date)} days`,
    formatDate(member.membership_start_date),
    formatDate(member.membership_end_date),
    formatCurrency(Number(invoice.amount_paid || 0)),
    formatCurrency(Number(invoice.plan_amount || 0)),
    formatCurrency(Number(invoice.pending_due || 0)),
  ]

  const metaResp = await fetch(`https://graph.facebook.com/v25.0/${phoneId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: phone,
      type: 'template',
      template: {
        name: 'gym_invoice',
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: params.map((text) => ({ type: 'text', text })),
          },
        ],
      },
    }),
  })

  const metaBody = await metaResp.json().catch(() => ({}))
  const ok = metaResp.ok && Boolean(metaBody?.messages?.[0]?.id)
  if (!ok) {
    console.error('Auto gym_invoice WhatsApp send failed:', metaResp.status, metaBody)
  }
  return { sent: ok, status: metaResp.status }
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

    // Best-effort ₹0 Resend email owner alert right after verified payment capture
    const resendKey = Deno.env.get('RESEND_API_KEY')?.trim() ?? ''
    const adminEmail = Deno.env.get('ADMIN_ALERT_EMAIL')?.trim() ?? ''
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'GYM Management <onboarding@resend.dev>'
    let emailAlert: Record<string, unknown> = { skipped: 'not_configured' }
    if (resendKey && adminEmail && data?.status === 'paid' && data?.member_id) {
      try {
        const rupees = Math.round(amountPaise / 100).toLocaleString('en-IN')
        const mailResp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [adminEmail],
            subject: `Payment Received · ₹${rupees} (Roll #${data.roll_number ?? '—'})`,
            html: `<p><strong>GPay / UPI payment captured via Razorpay.</strong><br/>Roll: #${data.roll_number ?? '—'}<br/>Amount: ₹${rupees}<br/>Receipt: ${data.receipt_number ?? '—'}</p>`,
          }),
        })
        emailAlert = { sent: mailResp.ok }
      } catch {
        emailAlert = { sent: false }
      }
    }

    // Best-effort automatic WhatsApp invoice right after verified payment capture
    let whatsapp: Record<string, unknown> = { skipped: 'already_paid' }
    if (data?.status === 'paid' && data?.member_id) {
      const { data: settings } = await serviceClient
        .from('gym_public_settings')
        .select('public_base_url')
        .eq('id', true)
        .maybeSingle()
      const originBase = settings?.public_base_url || 'https://gym-management-inky-psi.vercel.app'
      try {
        whatsapp = await sendInvoiceWhatsApp(serviceClient, data.member_id, originBase)
      } catch (waErr) {
        console.error('Auto WhatsApp invoice error:', waErr)
        whatsapp = { sent: false, error: 'exception' }
      }
    }

    return jsonResponse({ ok: true, result: data, emailAlert, whatsapp })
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
