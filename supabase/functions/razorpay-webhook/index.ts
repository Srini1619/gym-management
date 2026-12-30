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

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function buildEmailRow(label: string, value: string, highlight = false) {
  return `<tr>
    <td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(label)}</td>
    <td style="padding:7px 0;text-align:right;color:${highlight ? '#60a5fa' : '#eaf1fb'};font-weight:700;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(value)}</td>
  </tr>`
}

async function sendInvoiceEmail(
  serviceClient: ReturnType<typeof createClient>,
  memberId: string,
  originBase: string,
  receiptNumber: string,
) {
  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim() ?? ''
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'GYM Management <onboarding@resend.dev>'
  if (!resendKey || !memberId) {
    return { skipped: 'missing_resend_api_key' }
  }

  const { data: contactRow } = await serviceClient
    .from('members')
    .select('email')
    .eq('id', memberId)
    .maybeSingle()
  const toEmail = String(contactRow?.email ?? '').trim().toLowerCase()
  if (!toEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toEmail)) {
    return { skipped: 'no_member_email' }
  }

  const { data: invoice, error: invError } = await serviceClient.rpc('get_public_invoice', {
    p_member_id: memberId,
  })
  if (invError || !invoice?.member) {
    return { skipped: 'invoice_lookup_failed' }
  }

  const member = invoice.member
  const invoiceUrl = `${originBase.replace(/\/+$/, '')}/invoice/${encodeURIComponent(member.id)}`
  const planName = String(invoice.plan?.name || member.membership_plan)
  const duration = `${durationDays(member.membership_start_date, member.membership_end_date)} Days`
  const rows = [
    buildEmailRow('Member ID', String(member.roll_number)),
    buildEmailRow('Plan Name', planName),
    buildEmailRow('Duration', duration),
    buildEmailRow('Start Date', formatDate(member.membership_start_date)),
    buildEmailRow('End Date', formatDate(member.membership_end_date)),
    buildEmailRow('Amount Paid', formatCurrency(Number(invoice.amount_paid || 0)), true),
    buildEmailRow('Plan Amount', formatCurrency(Number(invoice.plan_amount || 0))),
    buildEmailRow('Total Pending Due', formatCurrency(Number(invoice.pending_due || 0))),
  ].join('')

  const html = `
  <div style="margin:0;padding:28px;background:#0c111b;font-family:Segoe UI,Arial,sans-serif;color:#eaf1fb;">
    <div style="max-width:520px;margin:0 auto;border:1px solid rgba(59,130,246,0.35);border-radius:12px;background:#141d2e;padding:28px;">
      <p style="margin:0 0 8px;color:#60a5fa;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">GYM MANAGEMENT</p>
      <h1 style="margin:0 0 10px;font-size:24px;color:#eaf1fb;">Hi ${escapeHtml(String(member.full_name))},</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#cbd5e1;">Here&rsquo;s your invoice${receiptNumber ? ` (Receipt ${escapeHtml(receiptNumber)})` : ''},</p>
      <div style="margin:0 0 18px;padding:12px 14px;border-radius:8px;background:#0c111b;border:1px solid rgba(59,130,246,0.28);">
        <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#60a5fa;">PDF Invoice Link</p>
        <a href="${invoiceUrl}" style="font-size:12px;color:#eaf1fb;word-break:break-all;text-decoration:underline;">${escapeHtml(invoiceUrl)}</a>
      </div>
      <table style="width:100%;border-collapse:collapse;margin:0 0 20px;font-size:13px;">${rows}</table>
      <a href="${invoiceUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#2563eb;color:#eaf1fb;text-decoration:none;font-size:13px;font-weight:700;">Open / Print PDF Invoice</a>
      <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#cbd5e1;">Regards,<br/><strong style="color:#eaf1fb;">GYM MANAGEMENT</strong></p>
    </div>
  </div>`

  const mailResp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [toEmail],
      subject: `Your Gym Payment Receipt & Invoice${receiptNumber ? ` — ${receiptNumber}` : ''}`,
      html,
    }),
  })
  const mailBody = await mailResp.json().catch(() => ({}))
  const sent = mailResp.ok && Boolean(mailBody?.id)

  await serviceClient.from('free_notification_logs').insert({
    channel: 'email',
    event_type: 'invoice',
    recipient: toEmail,
    status: sent ? 'sent' : 'failed',
    detail: sent ? `id:${mailBody.id}` : String(mailBody?.message || `HTTP ${mailResp.status}`).slice(0, 400),
  })

  return { sent, status: mailResp.status }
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

    // Best-effort automatic 10-field Resend Email invoice to the member (WhatsApp kept dormant)
    let memberInvoiceEmail: Record<string, unknown> = { skipped: 'already_paid' }
    if (data?.status === 'paid' && data?.member_id) {
      const { data: settings } = await serviceClient
        .from('gym_public_settings')
        .select('public_base_url')
        .eq('id', true)
        .maybeSingle()
      const originBase = settings?.public_base_url || 'https://gym-management-inky-psi.vercel.app'
      try {
        memberInvoiceEmail = await sendInvoiceEmail(
          serviceClient,
          data.member_id,
          originBase,
          String(data.receipt_number ?? ''),
        )
      } catch (emailErr) {
        console.error('Auto invoice email error:', emailErr)
        memberInvoiceEmail = { sent: false, error: 'exception' }
      }
    }

    return jsonResponse({ ok: true, result: data, emailAlert, memberInvoiceEmail })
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
