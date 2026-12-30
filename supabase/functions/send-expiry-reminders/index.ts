import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

type ExpiryCandidate = {
  member_id: string
  member_name: string
  roll_number: string
  phone_number: string
  plan_name: string
  membership_end_date: string
  pending_due: number | string
}

type JsonRecord = Record<string, unknown>

function jsonResponse(body: JsonRecord, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function secureEquals(left: string, right: string) {
  if (left.length !== right.length) {
    return false
  }

  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

function indiaDate(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).formatToParts(value)
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value
  const year = part('year')
  const month = part('month')
  const day = part('day')
  if (!year || !month || !day) {
    throw new Error('Could not determine the current date in India.')
  }
  return `${year}-${month}-${day}`
}

function displayDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)))
}

function formatCurrency(value: number) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('The pending balance is invalid.')
  }
  return new Intl.NumberFormat('en-IN', {
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    style: 'currency',
  }).format(value)
}

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, '')
  const phone = digits.length === 10 ? `91${digits}` : digits
  if (!/^\d{8,15}$/.test(phone)) {
    throw new Error('The member phone number must contain 8–15 digits including country code.')
  }
  return phone
}

function expiryParams(candidate: ExpiryCandidate) {
  return [
    candidate.member_name,
    candidate.plan_name,
    `#${candidate.roll_number}`,
    displayDate(candidate.membership_end_date),
    formatCurrency(Number(candidate.pending_due)),
  ]
}

function providerErrorMessage(body: JsonRecord, status: number) {
  const providerError = body.error
  if (
    providerError &&
    typeof providerError === 'object' &&
    'message' in providerError &&
    typeof providerError.message === 'string'
  ) {
    return providerError.message.slice(0, 500)
  }
  return `WhatsApp Business API returned HTTP ${status}.`
}

async function updateNotification(
  serviceClient: ReturnType<typeof createClient>,
  notificationId: string,
  values: JsonRecord,
) {
  const { error } = await serviceClient
    .from('whatsapp_notification_logs')
    .update(values)
    .eq('id', notificationId)
  if (error) {
    throw new Error(`Notification history could not be updated: ${error.message}`)
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Use POST to run expiry reminders.' }, 405)
  }

  const expectedCronSecret = Deno.env.get('EXPIRY_REMINDER_CRON_SECRET')
  const receivedCronSecret = request.headers.get('x-cron-secret')
  if (!expectedCronSecret || !receivedCronSecret ||
    !secureEquals(expectedCronSecret, receivedCronSecret)) {
    return jsonResponse({ error: 'The scheduled-job credentials are invalid.' }, 401)
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase Edge Function secrets are incomplete.' }, 500)
  }

  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const today = indiaDate()
  const { data: candidates, error: candidatesError } = await serviceClient.rpc(
    'get_expiry_reminder_candidates',
    { p_today: today },
  )
  if (candidatesError) {
    console.error('Expiry reminder candidates could not be loaded:', candidatesError.message)
    return jsonResponse({ error: 'Expiry reminder candidates could not be loaded.' }, 500)
  }

  const accessToken = Deno.env.get('WHATSAPP_TOKEN')
  const phoneNumberId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')
  const counts = { sent: 0, failed: 0, pending: 0, skipped: 0 }
  const rows = (candidates ?? []) as ExpiryCandidate[]

  for (const candidate of rows) {
    let phone: string
    let params: string[]
    try {
      phone = normalizePhone(candidate.phone_number)
      params = expiryParams(candidate)
    } catch (error) {
      phone = candidate.phone_number
      params = []
      console.error(`Invalid expiry reminder data for member ${candidate.member_id}:`, error)
    }

    const messageBody = params.length === 5
      ? `gym_expiry | ${params.join(' | ')}`
      : 'gym_expiry | Invalid member contact or membership data.'
    const { data: log, error: logError } = await serviceClient
      .from('whatsapp_notification_logs')
      .insert({
        member_id: candidate.member_id,
        member_name: candidate.member_name,
        roll_number: candidate.roll_number,
        phone_number: candidate.phone_number,
        template_key: 'gym_expiry',
        message_body: messageBody,
        notice_date: today,
        status: 'pending',
      })
      .select('id')
      .single()

    if (logError?.code === '23505') {
      counts.skipped += 1
      continue
    }
    if (logError || !log) {
      counts.failed += 1
      console.error(`Expiry reminder could not be claimed for member ${candidate.member_id}:`, logError)
      continue
    }

    if (!accessToken || !phoneNumberId) {
      const reason = 'WhatsApp credentials are not configured. No message was sent.'
      try {
        await updateNotification(serviceClient, log.id, { error_message: reason })
      } catch (error) {
        console.error(`Pending expiry reminder ${log.id} could not be updated:`, error)
      }
      counts.pending += 1
      continue
    }

    if (params.length !== 5) {
      try {
        await updateNotification(serviceClient, log.id, {
          status: 'failed',
          error_message: 'Member contact or membership data is invalid.',
        })
      } catch (error) {
        console.error(`Invalid expiry reminder ${log.id} could not be updated:`, error)
      }
      counts.failed += 1
      continue
    }

    try {
      const response = await fetch(
        `https://graph.facebook.com/v25.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: phone,
            type: 'template',
            template: {
              name: 'gym_expiry',
              language: { code: 'en' },
              components: [{
                type: 'body',
                parameters: params.map((text) => ({ type: 'text', text })),
              }],
            },
          }),
          signal: AbortSignal.timeout(20_000),
        },
      )
      const responseText = await response.text()
      let responseBody: JsonRecord = {}
      try {
        const parsed: unknown = responseText ? JSON.parse(responseText) : {}
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          responseBody = parsed as JsonRecord
        }
      } catch {
        responseBody = {}
      }
      const messages = responseBody.messages
      const firstMessage = Array.isArray(messages) ? messages[0] : null
      const providerMessageId =
        typeof firstMessage === 'object' && firstMessage !== null && 'id' in firstMessage
          ? firstMessage.id
          : null

      if (!response.ok || typeof providerMessageId !== 'string') {
        const failure = providerErrorMessage(responseBody, response.status)
        await updateNotification(serviceClient, log.id, {
          status: 'failed',
          error_message: failure,
        })
        counts.failed += 1
        continue
      }

      await updateNotification(serviceClient, log.id, {
        status: 'sent',
        provider_message_id: providerMessageId,
        sent_at: new Date().toISOString(),
        error_message: null,
      })
      counts.sent += 1
    } catch (error) {
      const reason = error instanceof Error
        ? error.message.slice(0, 500)
        : 'The WhatsApp Business API request failed.'
      try {
        await updateNotification(serviceClient, log.id, {
          status: 'failed',
          error_message: reason,
        })
      } catch (updateError) {
        console.error(`Failed expiry reminder ${log.id} could not be updated:`, updateError)
      }
      counts.failed += 1
      console.error(`Expiry reminder failed for member ${candidate.member_id}:`, reason)
    }
  }

  return jsonResponse({ date: today, candidates: rows.length, ...counts })
})
