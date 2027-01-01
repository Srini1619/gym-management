import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isEmailProviderConfigured, sendEmail } from '../_shared/email.ts'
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

function formatInr(value: unknown) {
  const num = Number(value)
  if (!Number.isFinite(num)) return '₹0.00'
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(num)
}

function buildRow(label: string, value: string, highlight = false) {
  return `<tr>
    <td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(label)}</td>
    <td style="padding:7px 0;text-align:right;color:${highlight ? '#60a5fa' : '#eaf1fb'};font-weight:700;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(value)}</td>
  </tr>`
}

function buildEmailHtml(
  eventType: string,
  data: Record<string, unknown>,
  gymName = 'The Royal Fitness Manager',
) {
  const safeGym = escapeHtml(gymName)
  const name = escapeHtml(String(data.memberName || data.fullName || 'Member'))
  const plan = escapeHtml(String(data.plan || 'Membership'))
  const amount = data.amount !== undefined ? formatInr(data.amount) : ''
  const receipt = escapeHtml(String(data.receiptNumber || ''))
  const invoiceUrl = typeof data.invoiceUrl === 'string' && data.invoiceUrl.startsWith('http')
    ? data.invoiceUrl
    : ''
  const renewUrl = typeof data.renewUrl === 'string' && data.renewUrl.startsWith('http')
    ? data.renewUrl
    : ''

  let heading = `${safeGym} Update`
  let bodyLine = escapeHtml(String(data.message || 'Thank you for training with us.'))
  let tableHtml = ''
  let ctaLabel = ''
  let ctaUrl = ''

  if (eventType === 'invoice') {
    heading = `Hi ${name},`
    bodyLine = `Here&rsquo;s your invoice${receipt ? ` (Receipt ${receipt})` : ''},`
    const rows = [
      buildRow('Member ID', String(data.rollNumber || '—').replace(/^#/, '')),
      buildRow('Plan Name', String(data.plan || 'Membership')),
      data.duration ? buildRow('Duration', String(data.duration)) : '',
      data.startDate ? buildRow('Start Date', String(data.startDate)) : '',
      data.endDate ? buildRow('End Date', String(data.endDate)) : '',
      buildRow('Amount Paid', formatInr(data.amountPaid ?? data.amount ?? 0), true),
      data.planAmount !== undefined ? buildRow('Plan Amount', formatInr(data.planAmount)) : '',
      data.pendingDue !== undefined ? buildRow('Total Pending Due', formatInr(data.pendingDue)) : '',
    ].filter(Boolean).join('')
    const linkBlock = invoiceUrl
      ? `<div style="margin:0 0 18px;padding:12px 14px;border-radius:8px;background:#0c111b;border:1px solid rgba(59,130,246,0.28);">
          <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#60a5fa;">PDF Invoice Link</p>
          <a href="${invoiceUrl}" style="font-size:12px;color:#eaf1fb;word-break:break-all;text-decoration:underline;">${escapeHtml(invoiceUrl)}</a>
        </div>`
      : ''
    tableHtml = `${linkBlock}<table style="width:100%;border-collapse:collapse;margin:0 0 20px;font-size:13px;">${rows}</table>`
    if (invoiceUrl) {
      ctaLabel = 'Open / Print PDF Invoice'
      ctaUrl = invoiceUrl
    }
  } else if (eventType === 'welcome') {
    heading = 'Welcome to the Floor!'
    bodyLine = `Hi ${name}, welcome to ${safeGym}! We received your request for the <strong>${plan}</strong> plan. Our team will confirm your membership shortly.`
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
    bodyLine = `Your ${safeGym} email automation is live and delivering in seconds. Welcome, 10-field Invoice, and daily 09:00 AM IST Expiry emails are all ready!`
  }

  return `
  <div style="margin:0;padding:28px;background:#0c111b;font-family:Segoe UI,Arial,sans-serif;color:#eaf1fb;">
    <div style="max-width:520px;margin:0 auto;border:1px solid rgba(59,130,246,0.35);border-radius:12px;background:#141d2e;padding:28px;">
      <p style="margin:0 0 8px;color:#60a5fa;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">${safeGym.toUpperCase()}</p>
      <h1 style="margin:0 0 14px;font-size:24px;color:#eaf1fb;">${heading}</h1>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd5e1;">${bodyLine}</p>
      ${tableHtml}
      ${ctaUrl ? `<a href="${ctaUrl}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#2563eb;color:#eaf1fb;text-decoration:none;font-size:13px;font-weight:700;">${ctaLabel}</a>` : ''}
      <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#cbd5e1;">Regards,<br/><strong style="color:#eaf1fb;">${safeGym.toUpperCase()}</strong></p>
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

    const serviceClient = supabaseUrl && serviceRoleKey
      ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
      : null

    let gymName = 'The Royal Fitness Manager'
    let configuredOwnerEmail = ''
    if (serviceClient) {
      const { data: brandRow } = await serviceClient
        .from('gym_public_settings')
        .select('gym_name,gym_email')
        .eq('id', true)
        .maybeSingle()
      if (brandRow?.gym_name) gymName = String(brandRow.gym_name).trim() || gymName
      if (brandRow?.gym_email) configuredOwnerEmail = String(brandRow.gym_email).trim().toLowerCase()
    }

    const rawTo = String(
      payload.to || (isOwnerEvent ? (configuredOwnerEmail || adminAlertEmail) : ''),
    ).trim().toLowerCase()

    if (!EMAIL_PATTERN.test(rawTo)) {
      return jsonResponse({
        ok: false,
        skipped: true,
        message: isOwnerEvent
          ? 'Set ADMIN_ALERT_EMAIL secret to receive owner email alerts.'
          : 'Provide a valid recipient email address.',
      })
    }

    if (!isEmailProviderConfigured()) {
      if (serviceClient) {
        await serviceClient.from('free_notification_logs').insert({
          channel: 'email',
          event_type: eventType,
          recipient: rawTo,
          status: 'skipped',
          detail: 'BREVO_API_KEY / RESEND_API_KEY not configured yet.',
        })
      }
      return jsonResponse({
        ok: false,
        skipped: true,
        message: 'Set BREVO_API_KEY (no domain needed) or RESEND_API_KEY in Supabase Edge Function secrets.',
      })
    }

    const subject =
      String(payload.subject || '').trim() ||
      (eventType === 'invoice'
        ? `${gymName} — Payment Receipt & Invoice${eventData.receiptNumber ? ` (${eventData.receiptNumber})` : ''}`
        : eventType === 'welcome'
          ? `Welcome to ${gymName} — ${String(eventData.plan || 'Membership')}`
          : eventType === 'expiry_reminder'
            ? `${gymName} — Membership Renewal Reminder`
            : eventType === 'owner_join_alert'
              ? `New Join Request · ${gymName}`
              : eventType === 'owner_payment_alert'
                ? `Payment Received · ${gymName}`
                : eventType === 'test_email'
                  ? `${gymName} — Email Alerts Connected!`
                  : `${gymName} Notification`)

    const result = await sendEmail({
      to: rawTo,
      subject,
      html: buildEmailHtml(eventType, eventData, gymName),
      senderName: gymName,
    })

    if (serviceClient) {
      await serviceClient.from('free_notification_logs').insert({
        channel: 'email',
        event_type: eventType,
        recipient: rawTo,
        status: result.sent ? 'sent' : result.skipped ? 'skipped' : 'failed',
        detail: result.sent
          ? `${result.provider}:${result.id}`
          : String(result.error || `HTTP ${result.status ?? 0}`).slice(0, 400),
      })
    }

    if (result.skipped) {
      return jsonResponse({
        ok: false,
        skipped: true,
        provider: result.provider,
        message: result.error || 'Email provider not fully configured.',
      })
    }
    if (!result.sent) {
      throw new HttpError(502, result.error || 'Email provider could not deliver the email.')
    }

    return jsonResponse({ ok: true, sent: true, provider: result.provider, id: result.id })
  } catch (error) {
    return errorResponse(error)
  }
})
