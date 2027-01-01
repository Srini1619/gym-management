export type EmailSendResult = {
  sent: boolean
  skipped?: boolean
  provider: 'brevo' | 'resend' | 'none'
  id?: string
  status?: number
  error?: string
}

function parseFromHeader(value: string, fallbackName: string) {
  const trimmed = value.trim()
  const match = trimmed.match(/^(.*?)<([^>]+)>$/)
  if (match) {
    return {
      name: match[1].trim().replace(/^"|"$/g, '') || fallbackName,
      email: match[2].trim(),
    }
  }
  return { name: fallbackName, email: trimmed }
}

export function isEmailProviderConfigured() {
  return Boolean(
    Deno.env.get('BREVO_API_KEY')?.trim() ||
    Deno.env.get('RESEND_API_KEY')?.trim(),
  )
}

export async function sendEmail({
  to,
  subject,
  html,
  senderName,
}: {
  to: string
  subject: string
  html: string
  senderName?: string
}): Promise<EmailSendResult> {
  const brevoKey = Deno.env.get('BREVO_API_KEY')?.trim() ?? ''
  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim() ?? ''
  const fromName = senderName?.trim() || Deno.env.get('EMAIL_FROM_NAME')?.trim() || 'The Royal Fitness Manager'

  if (brevoKey) {
    const rawSender =
      Deno.env.get('BREVO_FROM_EMAIL')?.trim() ||
      Deno.env.get('ADMIN_ALERT_EMAIL')?.trim() ||
      ''
    const sender = parseFromHeader(rawSender, fromName)
    if (!sender.email) {
      return {
        sent: false,
        skipped: true,
        provider: 'brevo',
        error: 'Set BREVO_FROM_EMAIL (your verified Brevo sender email) in Supabase secrets.',
      }
    }

    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': brevoKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: senderName?.trim() || sender.name, email: sender.email },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    })
    const body = await resp.json().catch(() => ({}))
    const id = typeof body?.messageId === 'string' ? body.messageId : undefined
    const sent = resp.ok && Boolean(id)
    return {
      sent,
      provider: 'brevo',
      id,
      status: resp.status,
      error: sent ? undefined : String(body?.message || body?.code || `HTTP ${resp.status}`).slice(0, 400),
    }
  }

  if (resendKey) {
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || `${fromName} <onboarding@resend.dev>`
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html,
      }),
    })
    const body = await resp.json().catch(() => ({}))
    const id = typeof body?.id === 'string' ? body.id : undefined
    const sent = resp.ok && Boolean(id)
    return {
      sent,
      provider: 'resend',
      id,
      status: resp.status,
      error: sent ? undefined : String(body?.message || `HTTP ${resp.status}`).slice(0, 400),
    }
  }

  return {
    sent: false,
    skipped: true,
    provider: 'none',
    error: 'Set BREVO_API_KEY (recommended, no domain needed) or RESEND_API_KEY in Supabase secrets.',
  }
}
