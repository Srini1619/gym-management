import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isEmailProviderConfigured, sendEmail } from '../_shared/email.ts'

type ExpiryEmailCandidate = {
  member_id: string
  member_name: string
  roll_number: string
  email: string
  plan_name: string
  membership_end_date: string
  pending_due: number | string
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function secureEquals(left: string, right: string) {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return diff === 0
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

function indiaDate(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(value)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

function displayDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

function formatInr(amount: number) {
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(amount)
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST for expiry email reminders.' }, 405)
  }

  const cronSecret = Deno.env.get('EXPIRY_REMINDER_CRON_SECRET')?.trim() ?? ''
  const providedSecret = request.headers.get('x-cron-secret')?.trim() ?? ''
  if (!cronSecret || !providedSecret || !secureEquals(providedSecret, cronSecret)) {
    return jsonResponse({ error: 'Unauthorized.' }, 401)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase secrets are incomplete.' }, 500)
  }
  if (!isEmailProviderConfigured()) {
    return jsonResponse({ ok: false, skipped: true, reason: 'missing_email_provider_key' })
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const today = indiaDate()

  const { data: settings } = await serviceClient
    .from('gym_public_settings')
    .select('public_base_url,gym_name')
    .eq('id', true)
    .maybeSingle()
  const gymName = String(settings?.gym_name || '').trim() || 'The Royal Fitness Manager'
  const safeGym = escapeHtml(gymName.toUpperCase())
  const baseUrl = String(settings?.public_base_url || 'https://gym-management-inky-psi.vercel.app').replace(/\/+$/, '')

  const { data: candidates, error: queryError } = await serviceClient.rpc(
    'get_expiry_email_candidates',
    { p_today: today },
  )
  if (queryError) {
    return jsonResponse({ error: queryError.message }, 500)
  }

  const list = (candidates ?? []) as ExpiryEmailCandidate[]
  let sentCount = 0
  let failedCount = 0

  for (const member of list) {
    const renewUrl = `${baseUrl}/renew/${encodeURIComponent(member.member_id)}`
    const dueFormatted = formatInr(Number(member.pending_due || 0))
    const endFormatted = displayDate(member.membership_end_date)

    const html = `
    <div style="margin:0;padding:28px;background:#0c111b;font-family:Segoe UI,Arial,sans-serif;color:#eaf1fb;">
      <div style="max-width:520px;margin:0 auto;border:1px solid rgba(59,130,246,0.35);border-radius:12px;background:#141d2e;padding:28px;">
        <p style="margin:0 0 8px;color:#60a5fa;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;">${safeGym} · RENEWAL REMINDER</p>
        <h1 style="margin:0 0 12px;font-size:24px;color:#eaf1fb;">Hi ${escapeHtml(member.member_name)},</h1>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd5e1;">
          Your gym membership needs renewal to keep your floor access &amp; streak active.
        </p>
        <table style="width:100%;border-collapse:collapse;margin:0 0 20px;font-size:13px;">
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid rgba(234,241,251,0.08);">Member ID</td><td style="padding:7px 0;text-align:right;color:#eaf1fb;font-weight:700;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(member.roll_number)}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid rgba(234,241,251,0.08);">Plan Name</td><td style="padding:7px 0;text-align:right;color:#eaf1fb;font-weight:700;border-bottom:1px solid rgba(234,241,251,0.08);">${escapeHtml(member.plan_name)}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid rgba(234,241,251,0.08);">End Date</td><td style="padding:7px 0;text-align:right;color:#fcd34d;font-weight:700;border-bottom:1px solid rgba(234,241,251,0.08);">${endFormatted}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;">Total Pending Due</td><td style="padding:7px 0;text-align:right;color:#60a5fa;font-weight:700;">${dueFormatted}</td></tr>
        </table>
        <a href="${renewUrl}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#2563eb;color:#eaf1fb;text-decoration:none;font-size:13px;font-weight:700;">Renew in 1 Tap</a>
        <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#cbd5e1;">Regards,<br/><strong style="color:#eaf1fb;">${safeGym}</strong></p>
      </div>
    </div>`

    try {
      const result = await sendEmail({
        to: member.email,
        subject: `${gymName} — Renewal Reminder (${member.plan_name} · #${member.roll_number})`,
        html,
        senderName: gymName,
      })

      await serviceClient.from('free_notification_logs').insert({
        channel: 'email',
        event_type: 'expiry_reminder',
        member_id: member.member_id,
        notice_date: today,
        recipient: member.email,
        status: result.sent ? 'sent' : result.skipped ? 'skipped' : 'failed',
        detail: result.sent
          ? `${result.provider}:${result.id}`
          : String(result.error || `HTTP ${result.status ?? 0}`).slice(0, 400),
      })

      if (result.sent) sentCount += 1
      else failedCount += 1
    } catch (err) {
      failedCount += 1
      await serviceClient.from('free_notification_logs').insert({
        channel: 'email',
        event_type: 'expiry_reminder',
        member_id: member.member_id,
        notice_date: today,
        recipient: member.email,
        status: 'failed',
        detail: err instanceof Error ? err.message.slice(0, 400) : 'exception',
      })
    }
  }

  return jsonResponse({
    ok: true,
    today,
    checked: list.length,
    sent: sentCount,
    failed: failedCount,
  })
})
