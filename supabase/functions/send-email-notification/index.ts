import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { corsHeaders, errorResponse, HttpError, jsonResponse } from '../_shared/http.ts'

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function buildEmailHtml(eventType: string, data: Record<string, unknown>) {
  const name = escapeHtml(String(data.memberName || data.fullName || 'Member'))
  const plan = escapeHtml(String(data.plan || 'Membership'))
  const amount = data.amount !== undefined ? `₹${Number(data.amount).toLocaleString('en-IN')}` : ''
  const receipt = escapeHtml(String(data.receiptNumber || ''))
  const invoiceUrl = typeof data.invoiceUrl === 'string' && data.invoiceUrl.startsWith('http')
    ? data.invoiceUrl
    : ''
  const renewUrl = typeof data.renewUrl === 'string' && data.renewUrl.startsWith('http')
    ? data.renewUrl
    : ''

  let heading = 'GYM Management Update'
  let bodyLine = escapeHtml(String(data.message || 'Thank you for training with us.'))
  let ctaLabel = ''
  let ctaUrl = ''

  if (eventType === 'invoice') {
    heading = `Payment Receipt ${receipt ? `· ${receipt}` : ''}`
    bodyLine = `Hi ${name}, we received your payment of <strong>${amount}</strong> for the <strong>${plan}</strong> plan.`
    if (invoiceUrl) {
      ctaLabel = 'View / Download Invoice'
      ctaUrl = invoiceUrl
    }
  } else if (eventType === 'welcome') {
    heading = 'Welcome to the Floor!'
    bodyLine = `Hi ${name}, we received your request for the <strong>${plan}</strong> plan. Our team will confirm your membership shortly.`
  } else if (eventType === 'expiry_reminder') {
    heading = 'Membership Renewal Reminder'
    bodyLine = `Hi ${name}, your <strong>${plan}</strong> membership is ending soon. Renew online in one tap to keep your streak alive!`
    if (renewUrl) {
      ctaLabel = 'Renew Membership Now'
      ctaUrl = renewUrl
    }
  } else if (eventType === 'owner_join_alert') {
    heading = 'New Join Request'
    bodyLine = `<strong>${name}</strong> submitted a registration request for <strong>${plan}</strong>${amount ? ` (${amount})` : ''}. Review it in Admin Dashboard.`
  } else if (eventType === 'owner_payment_alert') {
    heading = `Payment Received · ${amount}`
    bodyLine = `<strong>${name}</strong> paid <strong>${amount}</strong> for <strong>${plan}</strong>${receipt ? ` (Receipt: ${receipt})` : ''}.`
  } else if (eventType === 'test_email') {
    heading = 'Email Alerts Connected!'
    bodyLine = 'Your GYM Management Resend Email automation is live and delivering in seconds. You will receive instant payment & join alerts here!'
  }

  return `
  <div style="margin:0;padding:28px;background:#0c111b;font-family:Segoe UI,Arial,sans-serif;color:#eaf1fb;">
    <div style="max-width:520px;margin:0 auto;border:1px solid rgba(59,130,246,0.35);border-radius:12px;background:#141d2e;padding:28px;">
      <p style="margin:0 0 8px;color:#60a5fa;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">GYM MANAGEMENT</p>
      <h1 style="margin:0 0 14px;font-size:24px;color:#eaf1fb;">${heading}</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#cbd5e1;">${bodyLine}</p>
      ${ctaUrl ? `<a href="${ctaUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#2563eb;color:#eaf1fb;text-decoration:none;font-size:13px;font-weight:700;">${ctaLabel}</a>` : ''}
      <p style="margin:24px 0 0;font-size:11px;color:#64748b;">Train with intent · Automated email notification</p>
    </div>
  </div>`
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST for email notifications.' }, 405)
  }

  try {
    const resendKey = Deno.env.get('RESEND_API_KEY')?.trim() ?? ''
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'GYM Management <onboarding@resend.dev>'
    const adminAlertEmail = Deno.env.get('ADMIN_ALERT_EMAIL')?.trim().toLowerCase() ?? ''
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    let payload: unknown
    try {
      payload = await request.json()
    } catch {
      throw new HttpError(400, 'Invalid JSON body.')
    }
    if (!isRecord(payload)) {
      throw new HttpError(400, 'Body must be a JSON object.')
    }

    const eventType = String(payload.eventType || 'custom').trim()
    const eventData = isRecord(payload.data) ? payload.data : {}
    const isOwnerEvent = eventType === 'owner_join_alert' || eventType === 'owner_payment_alert'
    const rawTo = String(payload.to || (isOwnerEvent ? adminAlertEmail : '')).trim().toLowerCase()

    const serviceClient = supabaseUrl && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null

    if (!EMAIL_PATTERN.test(rawTo)) {
      return jsonResponse({
        ok: false,
        skipped: true,
        message: isOwnerEvent
          ? 'Set ADMIN_ALERT_EMAIL secret to receive owner email alerts.'
          : 'Provide a valid recipient email address.',
      })
    }

    if (!resendKey) {
      if (serviceClient) {
        await serviceClient.from('free_notification_logs').insert({
          channel: 'email',
          event_type: eventType,
          recipient: rawTo,
          status: 'skipped',
          detail: 'RESEND_API_KEY not configured yet.',
        })
      }
      return jsonResponse({
        ok: false,
        skipped: true,
        message: 'Set RESEND_API_KEY in Supabase Edge Function secrets to send instant emails.',
      })
    }

    const subject =
      String(payload.subject || '').trim() ||
      (eventType === 'invoice'
        ? 'Your Gym Payment Receipt & Invoice'
        : eventType === 'welcome'
          ? 'Welcome to GYM Management!'
          : eventType === 'expiry_reminder'
            ? 'Your Gym Membership Is Ending Soon'
            : eventType === 'owner_join_alert'
              ? 'New Gym Registration Request'
              : eventType === 'owner_payment_alert'
                ? 'New Gym Payment Received'
                : eventType === 'test_email'
                  ? 'GYM Management — Email Alerts Connected!'
                  : 'GYM Management Notification')

    const resendResp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [rawTo],
        subject,
        html: buildEmailHtml(eventType, eventData),
      }),
    })
    const resendBody = await resendResp.json().catch(() => ({}))
    const sent = resendResp.ok && Boolean(resendBody?.id)

    if (serviceClient) {
      await serviceClient.from('free_notification_logs').insert({
        channel: 'email',
        event_type: eventType,
        recipient: rawTo,
        status: sent ? 'sent' : 'failed',
        detail: sent ? `id:${resendBody.id}` : String(resendBody?.message || `HTTP ${resendResp.status}`).slice(0, 400),
      })
    }

    if (!sent) {
      throw new HttpError(502, String(resendBody?.message || 'Resend could not deliver the email.'))
    }

    return jsonResponse({ ok: true, sent: true, id: resendBody.id })
  } catch (error) {
    return errorResponse(error)
  }
})
